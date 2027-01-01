import { SHOP_PRICES, type ShopItem } from "../core/constants.js";
import type { GameEngine } from "../core/game-engine.js";
import { cpuShop } from "../ai/cpu.js";
import { SeededRng } from "../core/rng.js";

const SHOP_ITEMS = Object.keys(SHOP_PRICES) as ShopItem[];

export class ShopUi {
  cursor = 0;
  message = "";

  process(engine: GameEngine, key: string, rng: SeededRng): boolean {
    const id = engine.shopQueue[engine.shopIndex];
    const tank = engine.tanks[id];
    if (tank.type === "cpu") {
      cpuShop(engine, tank, rng);
      engine.advanceShop();
      return false;
    }
    if (key === "ArrowUp") this.cursor = (this.cursor + SHOP_ITEMS.length - 1) % SHOP_ITEMS.length;
    if (key === "ArrowDown") this.cursor = (this.cursor + 1) % SHOP_ITEMS.length;
    if (key === "Enter") {
      const item = SHOP_ITEMS[this.cursor];
      if (engine.buyItem(id, item, 1)) {
        this.message = `Bought ${item}`;
      } else {
        this.message = "Not enough money";
      }
    }
    if (key === "Tab" || key === "Escape") {
      engine.advanceShop();
      this.message = "";
      this.cursor = 0;
      return engine.phase !== "shop";
    }
    return false;
  }
}