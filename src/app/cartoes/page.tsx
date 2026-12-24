import { redirect } from "next/navigation";

/** Cartões foi reunida em Faturas: limite, saúde e taxas ficam lá. */
export default function CartoesPage() {
  redirect("/bills");
}
