import {
  Banknote,
  Bitcoin,
  BookOpen,
  Car,
  CircleHelp,
  Dumbbell,
  Gift,
  HeartPulse,
  Home,
  Landmark,
  PawPrint,
  Plane,
  Repeat,
  Shield,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Tag,
  Ticket,
  TrendingUp,
  Utensils,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

/** Identificadores gravados em Category.icon e InvestmentCategory.icon. */
const BY_KEY: Record<string, LucideIcon> = {
  home: Home,
  utensils: Utensils,
  "shopping-cart": ShoppingCart,
  "shopping-bag": ShoppingBag,
  car: Car,
  heart: HeartPulse,
  gamepad: Ticket,
  book: BookOpen,
  smartphone: Smartphone,
  wallet: Banknote,
  "trending-up": TrendingUp,
  "help-circle": CircleHelp,
  landmark: Landmark,
  bitcoin: Bitcoin,
  shield: Shield,
};

/** Usado quando a resposta da API traz só o nome. A ordem importa. */
const BY_NAME: [RegExp, LucideIcon][] = [
  [/sem categoria|outros/, CircleHelp],
  [/assinatura|recorrente|streaming/, Repeat],
  [/mercado|feira/, ShoppingCart],
  [/aliment|restaurante|lanche|delivery|bar/, Utensils],
  [/moradia|casa|aluguel|condominio/, Home],
  [/transporte|carro|combustivel|uber/, Car],
  [/viage/, Plane],
  [/saude|farmacia|medic/, HeartPulse],
  [/academia|esporte/, Dumbbell],
  [/lazer|entretenimento/, Ticket],
  [/educa|curso|livro/, BookOpen],
  [/servico|telefone|internet/, Smartphone],
  [/compra|vestuario|roupa/, ShoppingBag],
  [/pet/, PawPrint],
  [/presente|doac/, Gift],
  [/salario|renda extra|receita/, Banknote],
  [/cripto/, Bitcoin],
  [/previdencia|seguro/, Shield],
  [/renda fixa|banco|tarifa|imposto/, Landmark],
  [/invest|renda variavel|acoes|fundo/, TrendingUp],
];

export function categoryIconFor(name?: string | null, icon?: string | null): LucideIcon {
  if (icon && BY_KEY[icon]) return BY_KEY[icon];
  const normalized = (name ?? "Sem categoria")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  return BY_NAME.find(([pattern]) => pattern.test(normalized))?.[1] ?? Tag;
}

interface CategoryIconProps {
  /** Sem nome, mostra o ícone de "Sem categoria". */
  name?: string | null;
  icon?: string | null;
  className?: string;
}

/** Ícone cinza da categoria. A cor cadastrada aparece só na tela Categorias. */
export function CategoryIcon({ name, icon, className }: CategoryIconProps) {
  const Icon = categoryIconFor(name, icon);
  return (
    <Icon
      className={cn("h-[17px] w-[17px] shrink-0 text-muted-foreground", className)}
      strokeWidth={1.75}
      aria-hidden="true"
    />
  );
}
