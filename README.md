# deep-sea-depth

A Claude Code mod that turns your usage into a dive. The more of your **weekly limit** you use, the deeper the backdrop sinks, from the sunlit surface down to the 11,000 m trench. Your **5-hour limit** shows as the diver's oxygen tank.

이번 주 사용량만큼 바다가 깊어지고, 5시간 사용량은 산소 탱크로 보여주는 Claude Code 배경 mod예요.

## What you see

| Weekly usage | Zone | Depth | Sea life |
|---|---|---|---|
| 0–35% | Sunlit | 0–200 m | diver, coral reef with caustic light, clownfish and anemone, seahorse, octopus, crab, starfish, stingray, moon jellies, sardines, sea turtle |
| 35–60% | Twilight | 200–1,000 m | whale, shark, lanternfish with belly lights, submarine |
| 60–80% | Midnight | 1,000–4,000 m | shipwreck, giant squid, rainbow comb jelly |
| 80–92% | Abyss | 4,000–6,000 m | black smoker vent with tube worms, anglerfish, Atolla jellyfish |
| 92–100% | Hadal | 6,000–11,000 m | trench, snailfish, glowing siphonophore |

**Special visitors**

- Some hours bring a visitor: a humpback whale, manta ray, whale shark or orcas in the shallow zones, a sperm whale in the midnight zone.
- Dolphins play near the surface while your oxygen tank is 90% full or more.
- A shark closes in when the tank drops below 20%.
- The pearl clam on the reef floor opens about 2 hours in 10.
- Baby sea turtles swim by at weekends, and the coral spawns after dark (20:00–05:00 Korea time).
- The treasure chest by the shipwreck glitters while your tank is at 50% or more.
- Pass 10,000 m and a flag marks the Challenger Deep.
- The gauge names today's visitors on screen.

**More**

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
