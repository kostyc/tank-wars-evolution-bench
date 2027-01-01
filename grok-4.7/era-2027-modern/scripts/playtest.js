import { playMatchHeadless } from "../src/sim/match.js";

const errors = [];
const orig = console.error;
console.error = (...args) => {
  errors.push(args.join(" "));
  orig(...args);
};

const players = [
  { name: "HUMAN 1", type: "human", intel: 3, skill: 3, aggression: 3 },
  { name: "HUMAN 2", type: "human", intel: 3, skill: 3, aggression: 3 },
  { name: "CPU 3", type: "cpu", intel: 2, skill: 2, aggression: 3 },
  { name: "CPU 4", type: "cpu", intel: 3, skill: 3, aggression: 3 },
  { name: "CPU 5", type: "cpu", intel: 4, skill: 4, aggression: 4 },
  { name: "CPU 6", type: "cpu", intel: 5, skill: 5, aggression: 5 },
  { name: "CPU 7", type: "cpu", intel: 1, skill: 1, aggression: 1 },
  { name: "CPU 8", type: "cpu", intel: 3, skill: 4, aggression: 2 },
];

const result = playMatchHeadless(
  {
    seed: "1990",
    rounds: 10,
    walls: "random",
    terrain: "random",
    timer: 0,
    players,
  },
  { autoHuman: true },
);

console.log("PLAYTEST 8 players (2 Human + 6 CPU), 10 rounds, shop after each round");
console.log(`winner=${result.winner.name} wins=${result.winner.wins} earnings=${result.winner.earnings}`);
console.log(`turns=${result.turns} avgTurnMs=${result.avgTurnMs.toFixed(2)} matchOver=${result.state.matchOver} round=${result.state.round}`);
for (const line of result.state.log) console.log(" ", line);
if (!result.state.matchOver || result.state.round !== 10) {
  console.error("PLAYTEST FAIL: match did not complete 10 rounds");
  process.exit(1);
}
if (errors.length) {
  console.error("PLAYTEST FAIL: console errors", errors);
  process.exit(1);
}
console.log("PLAYTEST OK");
