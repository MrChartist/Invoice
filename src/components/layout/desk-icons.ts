import { Building2, CalendarDays, Cylinder, Dumbbell, Fuel, Gavel, Gem, GraduationCap, HardHat, KeyRound, Milk, Pill, Plane, Ship, ShieldCheck, Shirt, Smartphone, Snowflake, Sprout, Stethoscope, Store, Sun, Wheat, Wrench, type LucideIcon } from 'lucide-react';

/** Each trade's own desk wears its own icon (sidebar "Your work", Home's first tile), keyed by the `nav.w.<id>` label id. */
const DESK_ICONS: Readonly<Record<string, LucideIcon>> = {
  society: Building2, fees: GraduationCap, leases: KeyRound, solar: Sun, shipments: Ship, trips: Plane, deploy: ShieldCheck, works: HardHat,
  clinic: Stethoscope, workshop: Wrench, members: Dumbbell, appointments: CalendarDays, matters: Gavel, fuel: Fuel, gas: Cylinder,
  pharmacy: Pill, jewellery: Gem, apparel: Shirt, devices: Smartphone, inputs: Sprout, dairy: Milk, mill: Wheat, cold: Snowflake, farm: Sprout,
};

/** The icon of a desk's label key (`nav.w.clinic`) or id; a shop front for the rest (Tables, Front desk). */
export const deskIcon = (label: string): LucideIcon => DESK_ICONS[label.replace('nav.w.', '')] ?? Store;
