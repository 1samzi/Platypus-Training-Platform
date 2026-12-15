import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { ROLE_HOME } from "@/lib/roles";

export default async function Root() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.member) redirect("/auth/signout?reason=inactive");
  redirect(ROLE_HOME[session.member.role]);
}
