import { useAuth } from "../contexts/AuthContext";
import { roleHome } from "../utils/roles";
import { LecturerHome } from "../components/learning/LecturerHome";
import { StudentHome } from "../components/learning/StudentHome";
import "./dashboard.css";

/** Role home: lecturers see their teaching day, learners their study day. */
export function DashboardPage() {
  const { currentUser } = useAuth();
  const base = roleHome[currentUser!.role];
  if (currentUser!.role === "LECTURER")
    return <LecturerHome base={base} name={currentUser!.full_name} />;
  return <StudentHome base={base} name={currentUser!.full_name} />;
}
