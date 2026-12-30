import { redirect } from "next/navigation";

export default function MastersRedirectPage() {
  redirect("/metrics/patient-count/masters");
}
