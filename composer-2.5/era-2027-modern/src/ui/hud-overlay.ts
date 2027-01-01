import type { GameEngine } from "../core/game-engine.js";

export class HudOverlay {
  root: HTMLDivElement;
  legend: HTMLDivElement;
  helpPanel: HTMLDivElement;
  legendCollapsed = false;

  constructor(parent: HTMLElement) {
    this.root = document.createElement("div");
    this.root.className = "hud-root";
    this.legend = document.createElement("div");
    this.legend.className = "hud-legend";
    this.legend.innerHTML = `
      <button type="button" class="legend-toggle" aria-label="Toggle controls legend">⌨</button>
      <div class="legend-body">
        <div>←→ angle · ↑↓ power · Space fire</div>
        <div>A/D move · Q/E weapon · S shield · T tracer</div>
        <div>H help · P pause · Esc menu · F fullscreen</div>
        <div class="gamepad-hint">Gamepad: stick aim, RT/LT power, A fire</div>
      </div>`;
    this.helpPanel = document.createElement("div");
    this.helpPanel.className = "hud-help hidden";
    this.helpPanel.innerHTML = `
      <h2>Tank Wars Evolution</h2>
      <p>2027 edition — hot-seat + CPU. Shop after each round. Same rules as classic artillery.</p>
      <ul>
        <li>Arrows: angle/power (Shift = fine steps)</li>
        <li>Space fire · A/D move · S shield · Q/E weapon · T tracer</li>
        <li>P pause · Esc menu · H close help · F / ⌘⌃F fullscreen</li>
      </ul>
      <p>Press H to close.</p>`;
    this.root.appendChild(this.legend);
    this.root.appendChild(this.helpPanel);
    parent.appendChild(this.root);
    this.legend.querySelector(".legend-toggle")?.addEventListener("click", () => {
      this.legendCollapsed = !this.legendCollapsed;
      this.legend.classList.toggle("collapsed", this.legendCollapsed);
    });
  }

  setUiScale(scale: number): void {
    this.root.style.fontSize = `${14 * scale}px`;
  }

  update(engine: GameEngine | null, paused: boolean, helpOpen: boolean): void {
    if (!engine) {
      this.root.innerHTML = "";
      this.root.appendChild(this.legend);
      this.root.appendChild(this.helpPanel);
      return;
    }
    this.helpPanel.classList.toggle("hidden", !helpOpen);
    let status = this.root.querySelector(".hud-status") as HTMLDivElement | null;
    if (!status) {
      status = document.createElement("div");
      status.className = "hud-status";
      this.root.insertBefore(status, this.legend);
    }
    const t = engine.currentTank();
    const ammo =
      t.inventory.ammo[engine.selectedWeapon] ??
      (engine.selectedWeapon === "Shell" ? "∞" : 0);
    status.innerHTML = `
      <button type="button" class="hud-wind" aria-label="Wind">
        Wind ${engine.wind >= 0 ? "→" : "←"} ${Math.abs(engine.wind).toFixed(1)}
      </button>
      <span>Rnd ${engine.round}/${engine.settings.rounds}</span>
      <span class="hud-turn">${t.name}</span>
      <span>HP ${t.hp}</span>
      <span>$${t.money}</span>
      <span>${engine.selectedWeapon} · ${ammo}</span>
      <span>∠${t.angle.toFixed(0)}° · PWR ${engine.getPower()}</span>
      <span>Fuel ${t.fuel}</span>
      ${paused ? '<strong class="hud-pause">PAUSED</strong>' : ""}`;

    let shop = this.root.querySelector(".hud-shop") as HTMLDivElement | null;
    if (engine.phase === "shop") {
      if (!shop) {
        shop = document.createElement("div");
        shop.className = "hud-shop";
        this.root.appendChild(shop);
      }
      const id = engine.shopQueue[engine.shopIndex];
      const tank = engine.tanks[id];
      shop.innerHTML = `<h3>Shop — ${tank.name}</h3><p>Balance $${tank.money}</p><p>↑↓ select · Enter buy · Tab done</p>`;
    } else if (shop) shop.remove();

    let end = this.root.querySelector(".hud-match-end") as HTMLDivElement | null;
    if (engine.phase === "matchEnd") {
      if (!end) {
        end = document.createElement("div");
        end.className = "hud-match-end";
        this.root.appendChild(end);
      }
      const w = engine.matchWinner();
      const rows = engine.tanks
        .map((tk) => `<tr><td>${tk.name}</td><td>${tk.roundWins}</td><td>$${tk.totalEarnings}</td></tr>`)
        .join("");
      end.innerHTML = `<h3>Match over</h3><p>Winner: ${w?.name ?? "?"}</p>
        <table><thead><tr><th>Player</th><th>Wins</th><th>Earnings</th></tr></thead><tbody>${rows}</tbody></table>
        <p>Enter → menu</p>`;
    } else if (end) end.remove();
  }
}