import { FUEL_PER_CAN, ITEMS, START_FUEL, START_LOADOUT, WEAPONS, itemById, weaponById } from "./constants.js";

export function emptyInventory() {
  const inv = {};
  for (const w of WEAPONS) inv[w.id] = w.unlimited ? Infinity : 0;
  inv.heavy = START_LOADOUT.heavy;
  return inv;
}

export function emptyGear() {
  return {
    shield_light: 0,
    shield_medium: 0,
    shield_heavy: 0,
    deflector: 0,
    parachute: 0,
    repair: 0,
    tracer: 0,
    autodefense: 0,
  };
}

export function catalog() {
  const rows = [];
  for (const w of WEAPONS) {
    if (w.unlimited) continue;
    rows.push({ ...w, category: "weapon" });
  }
  for (const it of ITEMS) rows.push({ ...it, category: "item" });
  return rows;
}

export function canBuy(player, entry) {
  return player.money >= entry.price;
}

export function buy(player, id) {
  const weapon = weaponById(id);
  if (weapon && !weapon.unlimited) {
    if (player.money < weapon.price) return false;
    player.money -= weapon.price;
    player.inventory[id] = (player.inventory[id] || 0) + weapon.pack;
    return true;
  }
  const item = itemById(id);
  if (!item) return false;
  if (player.money < item.price) return false;
  player.money -= item.price;
  if (id === "fuel") {
    player.fuel += FUEL_PER_CAN;
  } else {
    player.gear[id] = (player.gear[id] || 0) + item.pack;
  }
  return true;
}

export function shopOrder(players, winnerId) {
  const living = [...players];
  living.sort((a, b) => {
    if (a.id === winnerId) return -1;
    if (b.id === winnerId) return 1;
    return a.id - b.id;
  });
  return living;
}

export function startingFuel() {
  return START_FUEL;
}
