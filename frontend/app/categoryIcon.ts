import {
  Building2,
  Car,
  Cigarette,
  CircleParking,
  FileWarning,
  Fuel,
  House,
  Landmark,
  Pill,
  Pizza,
  Shapes,
  Shirt,
  ShoppingBasket,
  Ticket,
  Wallet,
  Wifi,
  type LucideIcon,
} from "lucide-react";

const categories = new Map<string, LucideIcon>([
  ["Продукты", ShoppingBasket],
  ["Топливо", Fuel],
  ["Парковки", CircleParking],
  ["Быт", House],
  ["Машина", Car],
  ["Одежда", Shirt],
  ["Лекарства", Pill],
  ["Развлечения", Ticket],
  ["Табак", Cigarette],
  ["Фастфуд и доставка", Pizza],
  ["Штрафы", FileWarning],
  ["Прочее", Shapes],
]);

export function categoryIcon(name: string) {
  return categories.get(name) ?? Wallet;
}

export function paymentIcon(id: string, name: string) {
  if (id === "net" || /интернет|связь/i.test(name)) return Wifi;
  if (id === "home" || /коммун|дом/i.test(name)) return Building2;
  if (/авто|поездка/i.test(name)) return Car;
  if (id === "loan" || /кредит/i.test(name)) return Landmark;
  return categoryIcon(name);
}
