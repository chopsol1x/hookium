import type { Metadata } from "next";
import { Create } from "@/components/create/Create";

export const metadata: Metadata = { title: "Create a token" };
export default function Page() {
  return <Create />;
}
