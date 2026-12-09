import { useEffect, useState } from "react";
import { researchApi } from "../../api/researchApi";
import { ErrorNotice, Loading } from "../ui/Feedback";
function ResearchChart({
  runId,
  name,
  revision,
}: {
  runId: string;
  name: string;
  revision: number;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let alive = true;
    let blobUrl: string | null = null;
    setUrl(null);
    setError("");
    void researchApi
      .artifact(runId, name)
      .then((blob) => {
        if (!alive) return;
        blobUrl = URL.createObjectURL(blob);
        setUrl(blobUrl);
      })
      .catch((failure: unknown) => {
        if (alive)
          setError(
            failure instanceof Error
              ? failure.message
              : "Không tải được biểu đồ.",
          );
      });
    return () => {
      alive = false;
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [runId, name, revision, retry]);
  return (
    <figure className="research-chart">
      {error ? (
        <ErrorNotice message={error} retry={() => setRetry(retry + 1)} />
      ) : url ? (
        <img src={url} alt={`Biểu đồ kết quả thực đo: ${name}`} />
      ) : (
        <Loading label="Đang tải biểu đồ…" />
      )}
      <figcaption className="muted text-xs break-all mt-2">{name}</figcaption>
    </figure>
  );
}
export function ResearchCharts({
  runId,
  artifacts,
  revision,
}: {
  runId: string;
  artifacts: string[];
  revision: number;
}) {
  const figures = artifacts.filter((name) => /\.png$/i.test(name));
  if (!figures.length)
    return (
      <p className="muted text-sm">Chưa có biểu đồ đo được cho lượt này.</p>
    );
  return (
    <div className="research-charts">
      {figures.map((name) => (
        <ResearchChart
          key={name}
          runId={runId}
          name={name}
          revision={revision}
        />
      ))}
    </div>
  );
}
