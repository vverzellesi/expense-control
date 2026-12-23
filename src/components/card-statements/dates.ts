import { monthName } from "@/components/common/month";

export const monthOf = (date: string) => monthName({ month: Number(date.slice(5, 7)) });
export const displayDate = (date: string) => Number(date.slice(-2)) + " de " + monthOf(date);
