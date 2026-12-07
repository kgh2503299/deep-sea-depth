# deep-sea-depth

A Claude Code mod that turns your usage into a dive. The more of your **weekly limit** you use, the deeper the backdrop sinks, from the sunlit surface down to the 11,000 m trench. Your **5-hour limit** shows as the diver's oxygen tank.

이번 주 사용량만큼 바다가 깊어지고, 5시간 사용량은 산소 탱크로 보여주는 Claude Code 배경 mod예요.

## What you see

| Weekly usage | Zone | Depth | Sea life |
|---|---|---|---|
| 0–35% | Sunlit | 0–200 m | diver, coral reef with caustic light, clownfish and anemone, seahorse, octopus, crab, starfish, stingray, moon jellies, sardines, sea turtle; seagrass in front |
| 35–60% | Twilight | 200–1,000 m | whale, shark, lanternfish with belly lights, submarine; sea fans and sponges in front |
| 60–80% | Midnight | 1,000–4,000 m | shipwreck, giant squid, rainbow comb jelly; cold-water coral and glowing sea pens in front |
| 80–92% | Abyss | 4,000–6,000 m | black smoker vent with tube worms, anglerfish, Atolla jellyfish; glass sponges, sea lilies, sea cucumbers |
| 92–100% | Hadal | 6,000–11,000 m | trench, snailfish, glowing siphonophore; bare rock |

Plants need light, so they only grow in the sunlit zone. Deeper, the foreground is animals that need none.

Each zone is a painted scene, and every creature and object is drawn from an AI picture traced to vector art, all in one style. When a busy scene would be too large for the backdrop, guests and then the other creatures switch to simpler hand-drawn shapes, so the painting stays.

**Special guests**

| Guest | When | Zone |
|---|---|---|
| ★ Mermaid, Megalodon, Kraken, Atlantis ruins, Abyss ghost | 0.3% of hours each, one legend per zone | sunlit → hadal |
| ◆ Blue whale, ocean sunfish, oarfish, dumbo octopus | 5% of hours each | by zone |
| Humpback whale, manta ray, whale shark, orcas, sperm whale | 4 hours in 10, one per hour | sunlit to midnight |
| Dolphins | oxygen 90% or more | sunlit |
| Shark | oxygen below 20% | sunlit, twilight |
| Pearl clam opens | about 2 hours in 10 | sunlit |
| Baby sea turtles | Saturdays and Sundays | sunlit |
| Coral spawning, glowing plankton | night, 20:00–05:00 | sunlit (plankton also twilight) |
| Full moon | night, within 1.5 days of a full moon | sunlit, twilight |
| Friday parade | Friday from 18:00 | sunlit, twilight |
| Jellyfish bloom | June to August | sunlit |
| Yellowtail school | December to February | sunlit |
| Christmas coral | December 20–26 | sunlit, twilight |
| Treasure chest glitters | oxygen 50% or more | midnight |
| Challenger Deep flag | deeper than 10,000 m | hadal |

Times and dates are Korea time (UTC+9). The gauge names the guests on screen; the first time you meet a rare guest or a legend, a toast tells you.

**More**

- Type `/deep-sea` for your collection: who you have met, and the conditions of the rest. Its output never goes to the model.
- `/deep-sea off` turns the backdrop off (so another theme mod can show) and `/deep-sea on` brings it back; the choice is kept across sessions.
- Crossing into a new zone, the scene sinks into it and the water colour fades across.
- The shallow zones turn to moonlit night from 20:00 to 05:00.
- When the 5-hour window refills, bubbles pour up for a minute and the tank says so.
- A gauge on the right shows the current depth and this week's maximum depth.
- Click a shallower zone on the gauge to look at it for 10 seconds; the scene then sinks back to where you are. Zones deeper than your current depth stay locked.
- The oxygen tank shows how much of the 5-hour window is left. It turns red below 20% and tells you when it refills.
- Below the sunlit zone, the app switches to dark mode so text stays readable.
- It adds no tokens: the app draws the backdrop, and nothing is sent to the model.

## Requirements

- The Claude desktop app or mobile app. The terminal does not draw backdrops.
- Claude Code 2.1.330 or newer. Older engines do not know the click event and do not load the mod.
- A Claude subscription. Usage readings come from your plan's rate limits and show after the first reply in a session.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install deep-sea-depth --marketplace kgh2503299/deep-sea-depth
```

From a shell:

```
claude plugin install deep-sea-depth --marketplace kgh2503299/deep-sea-depth
```

Answer `y` to add the marketplace, then choose the user scope.

In the desktop app, where `/plugin` does not run: click + next to the prompt box, then Plugins, Add marketplace with `kgh2503299/deep-sea-depth`, then Add plugin.

## Tests

```
claude plugin test .
```
