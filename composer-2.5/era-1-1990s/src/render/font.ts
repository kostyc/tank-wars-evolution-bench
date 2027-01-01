const CHAR_W = 6;
const CHAR_H = 8;

const GLYPHS: Record<string, number[]> = {};

function def(ch: string, rows: string[]): void {
  GLYPHS[ch] = rows.map((r) => parseInt(r.replace(/\./g, "0").replace(/#/g, "1"), 2));
}

"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,!?-+/%:()[]".split("").forEach((c) => {
  if (!GLYPHS[c]) GLYPHS[c] = new Array(8).fill(0);
});

def("A", ["..#...", ".#.#..", "#...#.", "#####.", "#...#.", "#...#.", "#...#.", "......"]);
def("B", ["####..", "#...#.", "####..", "#...#.", "#...#.", "#...#.", "####..", "......"]);
def(" ", ["......", "......", "......", "......", "......", "......", "......", "......"]);
def("0", [".###..", "#...#.", "#..##.", "#.#.#.", "##..#.", "#...#.", ".###..", "......"]);
def("1", ["..#...", ".##...", "..#...", "..#...", "..#...", "..#...", ".###..", "......"]);
def("-", ["......", "......", "......", "######", "......", "......", "......", "......"]);
def(":", ["......", "..#...", "..#...", "......", "..#...", "..#...", "......", "......"]);

export function drawText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  scale = 1,
): void {
  ctx.fillStyle = color;
  let cx = x;
  for (const ch of text) {
    const g = GLYPHS[ch] ?? GLYPHS[" "] ?? new Array(8).fill(0);
    for (let row = 0; row < CHAR_H; row++) {
      for (let col = 0; col < CHAR_W; col++) {
        if ((g[row] >> (CHAR_W - 1 - col)) & 1) {
          ctx.fillRect(cx + col * scale, y + row * scale, scale, scale);
        }
      }
    }
    cx += (CHAR_W + 1) * scale;
  }
}