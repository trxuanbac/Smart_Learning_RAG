"""Production boundary checks; Docker checks never publish ports or request certificates."""

from dataclasses import dataclass
import ipaddress
import json
import os
from pathlib import Path
import shlex
import shutil
import subprocess
import time
import uuid

import pytest
import yaml


ROOT = Path(__file__).resolve().parents[3]
COMPOSE = ROOT / "docker-compose.production.yml"
NGINX = ROOT / "deploy/nginx.production.conf"
CADDY = ROOT / "deploy/Caddyfile"


@pytest.fixture(scope="module")
def production():
    assert COMPOSE.is_file(), "Standalone production compose is missing"
    return yaml.safe_load(COMPOSE.read_text())


@dataclass
class Directive:
    name: str
    args: list[str]
    children: list["Directive"]


def parse_nginx(source: str) -> list[Directive]:
    """Parse directive boundaries so security checks inspect the active context."""
    lexer = shlex.shlex(source, posix=True, punctuation_chars="{};")
    lexer.whitespace_split = True
    tokens = iter(lexer)

    def block(nested=False):
        nodes = []
        for token in tokens:
            if token == "}":
                assert nested, "Unexpected closing nginx block"
                return nodes
            args = [token]
            for token in tokens:
                if token == ";":
                    nodes.append(Directive(args[0], args[1:], []))
                    break
                if token == "{":
                    nodes.append(Directive(args[0], args[1:], block(True)))
                    break
                args.append(token)
            else:
                raise AssertionError("Unterminated nginx directive")
        assert not nested, "Unterminated nginx block"
        return nodes

    return block()


def named(nodes, name):
    return [node for node in nodes if node.name == name]


@pytest.fixture(scope="module")
def nginx():
    assert NGINX.is_file(), "Production nginx configuration is missing"
    return parse_nginx(NGINX.read_text())


def test_only_https_gateway_publishes_ports_and_database_has_no_route_to_edge(production):
    services = production["services"]
    assert set(services) == {"gateway", "frontend", "backend", "postgres", "office"}
    for service, config in services.items():
        if service == "office":
            assert config["network_mode"] == "none"
            assert config["read_only"] and config["cap_drop"] == ["ALL"]
            assert config["volumes"] == ["office_ipc:/app/office-ipc"]
            assert not set(config["environment"]) & {"DATABASE_URL", "JWT_SECRET_KEY", "GEMINI_API_KEY", "OPENAI_API_KEY"}
            assert "office_ipc:/app/office-ipc:ro" in services["backend"]["volumes"]
        else:
            assert not config.get("network_mode")
        assert not config.get("privileged", False)
        if service != "gateway":
            assert not config.get("ports"), f"{service} must stay private"
    ports = services["gateway"]["ports"]
    assert set(ports) == {"80:80", "443:443"}
    assert production["name"] == "smart-learning-rag-production"
    postgres_networks = set(services["postgres"]["networks"])
    assert not postgres_networks & set(services["gateway"]["networks"])
    assert not postgres_networks & set(services["frontend"]["networks"])
    assert postgres_networks <= set(services["backend"]["networks"])
    assert all(production["networks"][network]["internal"] for network in postgres_networks)


def test_gateway_is_the_only_trusted_peer_on_an_isolated_ingress(production, nginx):
    services = production["services"]
    ingress = production["networks"]["ingress"]
    assert ingress["internal"] is True
    peers = {name for name, service in services.items() if "ingress" in service.get("networks", {})}
    assert peers == {"gateway", "frontend"}
    gateway_ip = services["gateway"]["networks"]["ingress"]["ipv4_address"]
    subnet = ipaddress.ip_network(ingress["ipam"]["config"][0]["subnet"])
    assert ipaddress.ip_address(gateway_ip) in subnet
    trusted = named(nginx, "set_real_ip_from")
    assert len(trusted) == 1
    assert ipaddress.ip_network(trusted[0].args[0]).num_addresses == 1
    assert ipaddress.ip_network(trusted[0].args[0]).network_address == ipaddress.ip_address(
        gateway_ip
    )
    assert named(nginx, "real_ip_header")[0].args == ["X-Forwarded-For"]
    assert named(nginx, "real_ip_recursive")[0].args == ["on"]


def test_forwarded_https_and_rate_limit_identity_require_the_real_gateway(nginx, production):
    gateway_ip = production["services"]["gateway"]["networks"]["ingress"]["ipv4_address"]
    maps = named(nginx, "map")
    scheme = [node for node in maps if node.args[-1] == "$trusted_forwarded_proto"][0]
    assert scheme.args[0] == "$realip_remote_addr:$http_x_forwarded_proto"
    assert {(node.name, tuple(node.args)) for node in scheme.children} == {
        ("default", ("$scheme",)),
        (f"{gateway_ip}:https", ("https",)),
    }
    write_map = [node for node in maps if node.args[-1] == "$api_write_key"][0]
    read_map = [node for node in maps if node.args[-1] == "$api_read_key"][0]
    assert write_map.args[0] == read_map.args[0] == "$request_method"
    assert named(write_map.children, "default")[0].args == ["$binary_remote_addr"]
    for verb in ("GET", "HEAD", "OPTIONS"):
        assert named(read_map.children, verb)[0].args == ["$binary_remote_addr"]
    server = named(nginx, "server")[0]
    response_headers = {
        node.args[0]: node.args[1:] for node in named(server.children, "add_header")
    }
    assert response_headers["Cross-Origin-Opener-Policy"] == ["same-origin-allow-popups", "always"]
    assert response_headers["X-Content-Type-Options"] == ["nosniff", "always"]
    api = [node for node in named(server.children, "location") if node.args == ["/api/v1/"]][0]
    headers = {node.args[0]: node.args[1:] for node in named(api.children, "proxy_set_header")}
    assert headers["X-Forwarded-For"] == ["$remote_addr"]
    assert headers["X-Real-IP"] == ["$remote_addr"]
    assert headers["X-Forwarded-Proto"] == ["$trusted_forwarded_proto"]
    assert headers["Forwarded"] == [""]
    assert named(api.children, "proxy_pass")[0].args == ["http://backend:8000"]
    assert named(api.children, "proxy_buffering")[0].args == ["off"]
    assert named(api.children, "proxy_cache")[0].args == ["off"]
    assert named(api.children, "proxy_read_timeout")[0].args == ["180s"]
    assert named(api.children, "limit_req_status")[0].args == ["429"]


def test_persistent_state_single_worker_and_fixed_production_environment(production):
    services = production["services"]
    backend = services["backend"]
    command = shlex.split(backend["command"][-1])
    assert command[command.index("--workers") + 1] == "1"
    assert "alembic upgrade head" in backend["command"][-1]
    frontend_ip = services["frontend"]["networks"]["application"]["ipv4_address"]
    assert command[command.index("--forwarded-allow-ips") + 1] == frontend_ip
    assert backend["environment"]["APP_ENV"] == "production"
    assert backend["environment"]["DEV_SEED_PASSWORD"] == ""
    assert backend["environment"]["LLM_MODEL_NAME"].startswith("${LLM_MODEL_NAME:?")
    assert backend["environment"]["CORS_ORIGINS"].startswith("${CORS_ORIGINS:?")
    assert backend["environment"]["LLM_PROVIDER"] == "${LLM_PROVIDER:-gemini}"
    assert services["frontend"]["build"]["args"]["VITE_API_BASE_URL"] == "/api/v1"
    for config in services.values():
        assert config["logging"]["driver"] == "json-file"
        assert config["logging"]["options"] == {"max-size": "10m", "max-file": "3"}
        assert config["restart"] == "unless-stopped"
    expected = {
        "postgres": {"/var/lib/postgresql"},
        "backend": {
            "/app/data/uploads",
            "/app/data/chroma",
            "/app/data/embedding_models",
            "/app/data/research/runtime",
            "/app/data/ocr",
        },
        "gateway": {"/data", "/config"},
    }
    for service, paths in expected.items():
        mounts = services[service]["volumes"]
        persistent = {
            mount.split(":")[1] for mount in mounts if mount.split(":")[0] in production["volumes"]
        }
        assert paths <= persistent


def test_compose_renders_with_explicit_file_and_rejects_missing_domain(tmp_path):
    if not shutil.which("docker"):
        pytest.skip("Docker Compose CLI unavailable")
    env_file = tmp_path / ".env.production"
    values = {
        "PUBLIC_DOMAIN": "learning.example.com",
        "ACME_EMAIL": "ops@example.com",
        "POSTGRES_PASSWORD": "a" * 48,
        "JWT_SECRET_KEY": "b" * 48,
        "LLM_PROVIDER": "gemini",
        "LLM_MODEL_NAME": "synthetic-test-model",
        "GEMINI_API_KEY": "synthetic-test-key",
        "CORS_ORIGINS": '["https://learning.example.com"]',
    }
    env_file.write_text("\n".join(f"{key}={value}" for key, value in values.items()) + "\n")
    clean_env = {
        key: value
        for key, value in os.environ.items()
        if key not in values and not key.startswith("COMPOSE_")
    }
    command = [
        "docker",
        "compose",
        "--env-file",
        str(env_file),
        "-f",
        str(COMPOSE),
        "config",
        "--format",
        "json",
    ]
    result = subprocess.run(command, capture_output=True, text=True, env=clean_env, timeout=30)
    assert result.returncode == 0, result.stderr
    config = json.loads(result.stdout)
    assert not config["services"]["frontend"].get("ports")
    assert config["services"]["backend"]["environment"]["APP_ENV"] == "production"
    del values["PUBLIC_DOMAIN"]
    env_file.write_text("\n".join(f"{key}={value}" for key, value in values.items()) + "\n")
    result = subprocess.run(command, capture_output=True, text=True, env=clean_env, timeout=30)
    assert result.returncode != 0
    assert "PUBLIC_DOMAIN" in result.stderr


def docker_ready():
    if not shutil.which("docker"):
        pytest.skip("Docker unavailable")
    result = subprocess.run(
        ["docker", "info", "--format", "{{.ServerVersion}}"],
        capture_output=True,
        text=True,
        timeout=15,
    )
    if result.returncode:
        pytest.skip("Local Docker daemon unavailable or socket access restricted")


def local_image(candidates):
    for image in candidates:
        result = subprocess.run(
            ["docker", "image", "inspect", image], capture_output=True, timeout=15
        )
        if result.returncode == 0:
            return image
    pytest.skip(f"No local validation image among {', '.join(candidates)}; tests never pull images")


def test_caddy_validates_offline_without_starting_a_server():
    docker_ready()
    image = local_image(["caddy:2-alpine"])
    result = subprocess.run(
        [
            "docker",
            "run",
            "--rm",
            "--network",
            "none",
            "--read-only",
            "--tmpfs",
            "/config",
            "--tmpfs",
            "/data",
            "--env",
            "PUBLIC_DOMAIN=learning.example.com",
            "--env",
            "ACME_EMAIL=ops@example.com",
            "--mount",
            f"type=bind,src={CADDY},dst=/etc/caddy/Caddyfile,readonly",
            image,
            "caddy",
            "validate",
            "--config",
            "/etc/caddy/Caddyfile",
            "--adapter",
            "caddyfile",
        ],
        capture_output=True,
        text=True,
        timeout=30,
    )
    assert result.returncode == 0, result.stdout + result.stderr


def test_nginx_rejects_forwarded_header_spoofing_and_limits_real_client_ips():
    """Run the actual nginx config on a private, temporary network with no host ports."""
    docker_ready()
    frontend_image = local_image(
        [
            "smart-learning-rag-production-check-frontend:latest",
            "smart-learning-rag-production-frontend:latest",
            "smart-learning-rag-acceptance-frontend:latest",
        ]
    )
    backend_image = local_image(
        [
            "smart-learning-rag-production-check-backend:latest",
            "smart-learning-rag-production-backend:latest",
            "smart-learning-rag-acceptance-backend:latest",
        ]
    )
    suffix = uuid.uuid4().hex[:10]
    network, web, backend = (
        f"production-boundary-{suffix}-{part}" for part in ("net", "web", "backend")
    )
    created = subprocess.run(
        ["docker", "network", "create", "--internal", "--subnet", "172.30.250.0/29", network],
        capture_output=True,
        text=True,
        timeout=20,
    )
    if created.returncode and "overlap" in created.stderr.lower():
        pytest.skip("Production ingress subnet already in use; existing networks left untouched")
    assert created.returncode == 0, created.stderr
    echo_server = """from http.server import BaseHTTPRequestHandler, HTTPServer
import json
class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        body = json.dumps(dict(self.headers)).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def log_message(self, *args):
        pass
HTTPServer(('0.0.0.0', 8000), Handler).serve_forever()
"""
    probe = """import json, urllib.request, urllib.error, sys
def request(client):
    req = urllib.request.Request('http://frontend:8080/api/v1/probe', data=b'', headers={'X-Forwarded-For': client, 'X-Forwarded-Proto': 'https', 'Forwarded': 'for=1.2.3.4;proto=https'})
    try:
        with urllib.request.urlopen(req, timeout=5) as response:
            return response.status, json.load(response)
    except urllib.error.HTTPError as exc:
        return exc.code, {}
mode = sys.argv[1]
initial = request('203.0.113.17')
assert initial[0] == 200, initial
headers = {key.lower(): value for key, value in initial[1].items()}
if mode == 'trusted':
    assert headers['x-forwarded-for'] == '203.0.113.17', headers
    assert headers['x-forwarded-proto'] == 'https', headers
    statuses = [request('203.0.113.17')[0] for _ in range(25)]
    assert 429 in statuses, statuses
    assert request('203.0.113.18')[0] == 200
else:
    assert headers['x-forwarded-for'] == '172.30.250.5', headers
    assert headers['x-real-ip'] == '172.30.250.5', headers
    assert headers['x-forwarded-proto'] == 'http', headers
    statuses = [request('198.51.100.' + str(i))[0] for i in range(1, 26)]
    assert 429 in statuses, statuses
assert 'forwarded' not in headers, headers
print(mode + ': forwarding identity, scheme and rate-limit boundary passed')
"""
    try:
        for command in (
            [
                "docker",
                "run",
                "-d",
                "--name",
                backend,
                "--network",
                network,
                "--ip",
                "172.30.250.4",
                "--network-alias",
                "backend",
                "--entrypoint",
                "python",
                backend_image,
                "-c",
                echo_server,
            ],
            [
                "docker",
                "run",
                "-d",
                "--name",
                web,
                "--network",
                network,
                "--ip",
                "172.30.250.3",
                "--network-alias",
                "frontend",
                "--read-only",
                "--tmpfs",
                "/tmp",
                "--tmpfs",
                "/var/cache/nginx",
                "--tmpfs",
                "/var/run",
                "--cap-drop",
                "ALL",
                "--security-opt",
                "no-new-privileges:true",
                "--mount",
                f"type=bind,src={NGINX},dst=/etc/nginx/conf.d/default.conf,readonly",
                frontend_image,
            ],
        ):
            result = subprocess.run(command, capture_output=True, text=True, timeout=25)
            assert result.returncode == 0, result.stderr
        validation = subprocess.run(
            ["docker", "exec", web, "nginx", "-t"], capture_output=True, text=True, timeout=15
        )
        assert validation.returncode == 0, validation.stdout + validation.stderr
        for attempt in range(20):
            health = subprocess.run(
                ["docker", "exec", web, "wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/"],
                capture_output=True,
                text=True,
                timeout=5,
            )
            if health.returncode == 0:
                break
            time.sleep(0.1)
        assert health.returncode == 0, health.stderr
        for address, mode in (("172.30.250.2", "trusted"), ("172.30.250.5", "untrusted")):
            result = subprocess.run(
                [
                    "docker",
                    "run",
                    "--rm",
                    "--network",
                    network,
                    "--ip",
                    address,
                    "--entrypoint",
                    "python",
                    backend_image,
                    "-c",
                    probe,
                    mode,
                ],
                capture_output=True,
                text=True,
                timeout=30,
            )
            assert result.returncode == 0, result.stdout + result.stderr
    finally:
        subprocess.run(["docker", "rm", "-f", web, backend], capture_output=True, timeout=20)
        subprocess.run(["docker", "network", "rm", network], capture_output=True, timeout=20)
