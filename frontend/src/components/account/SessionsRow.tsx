import { useState } from "react";
import { LogOut, MonitorSmartphone } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../contexts/AuthContext";
import { Button } from "../ui/Button";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { ExitDoor } from "../ui/DialogArt";

/** Revoke every session of the account, this one included. */
export function SessionsRow() {
  const { logoutEverywhere } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  return (
    <div className="settings-row">
      <div className="settings-row-label">
        <MonitorSmartphone size={18} aria-hidden="true" />
        Phiên đăng nhập
      </div>
      <div className="settings-row-content">
        <div>
          <span className="settings-row-value">
            Thiết bị này đang đăng nhập
          </span>
          <p className="account-help">
            Mất máy hoặc từng đăng nhập ở máy lạ? Đăng xuất khỏi mọi nơi.
          </p>
        </div>
        <ConfirmDialog
          open={open}
          onOpenChange={setOpen}
          title="Đăng xuất khỏi mọi thiết bị?"
          description="Mọi phiên đăng nhập của tài khoản, kể cả trên thiết bị này, sẽ hết hiệu lực. Bạn cần đăng nhập lại."
          confirmLabel="Đăng xuất mọi nơi"
          art={<ExitDoor className="exit-door-lg" />}
          onConfirm={async () => {
            await logoutEverywhere();
            navigate("/login", { replace: true });
          }}
          trigger={
            <Button variant="outline">
              <LogOut size={15} aria-hidden="true" />
              Đăng xuất mọi thiết bị
            </Button>
          }
        />
      </div>
    </div>
  );
}
