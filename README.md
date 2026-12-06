# deep-sea-depth

A Claude Code mod that turns your usage into a dive. The more of your **weekly limit** you use, the deeper the backdrop sinks, from the sunlit surface down to the 11,000 m trench. Your **5-hour limit** shows as the diver's oxygen tank.

이번 주 사용량만큼 바다가 깊어지고, 5시간 사용량은 산소 탱크로 보여주는 Claude Code 배경 mod예요.

## What you see

| Weekly usage | Zone | Depth | Sea life |
|---|---|---|---|
| 0–20% | Sunlit | 0–200 m | diver, tropical fish, sea turtle, coral |
| 20–40% | Twilight | 200–1,000 m | whale, shark, submarine |
| 40–60% | Midnight | 1,000–4,000 m | shipwreck, giant squid |
| 60–80% | Abyss | 4,000–6,000 m | anglerfish, glowing jellyfish |
| 80–100% | Hadal | 6,000–11,000 m | trench, snailfish |

- A gauge on the right shows the current depth and this week's maximum depth.
- The oxygen tank shows how much of the 5-hour window is left. It turns red below 20% and tells you when it refills.
- Below the sunlit zone, the app switches to dark mode so text stays readable.
- It adds no tokens: the app draws the backdrop, and nothing is sent to the model.

## Requirements

- The Claude desktop app or mobile app. The terminal does not draw backdrops.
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
