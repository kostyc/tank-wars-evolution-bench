import type { Inventory } from "./types.js";

export function emptyInventory(): Inventory {
  return {
    ammo: {},
    lightShield: 0,
    mediumShield: 0,
    heavyShield: 0,
    deflector: 0,
    parachute: 0,
    fuel: 5,
    repairKit: 0,
    tracer: 0,
    autoDefense: 0,
  };
}

export function giveShopItem(inv: Inventory, item: string, qty: number): void {
  const w = item as keyof Inventory["ammo"] & string;
  if (
    item === "Heavy Shell" ||
    item === "Mini Nuke" ||
    item === "Nuke" ||
    item === "Splitter" ||
    item === "Cluster Bomb" ||
    item === "Roller" ||
    item === "Bouncer" ||
    item === "Digger" ||
    item === "Dirt Bomb" ||
    item === "Napalm" ||
    item === "Railgun" ||
    item === "Homing Missile" ||
    item === "Earthquake"
  ) {
    inv.ammo[w] = (inv.ammo[w] ?? 0) + qty;
    return;
  }
  switch (item) {
    case "Light Shield":
      inv.lightShield += qty;
      break;
    case "Medium Shield":
      inv.mediumShield += qty;
      break;
    case "Heavy Shield":
      inv.heavyShield += qty;
      break;
    case "Deflector Shield":
      inv.deflector += qty;
      break;
    case "Parachute":
      inv.parachute += qty;
      break;
    case "Fuel":
      inv.fuel += qty;
      break;
    case "Repair Kit":
      inv.repairKit += qty;
      break;
    case "Tracer":
      inv.tracer += qty;
      break;
    case "Auto-Defense":
      inv.autoDefense += qty;
      break;
    default:
      break;
  }
}