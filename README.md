# @relintio/vue-agent

Runtime application security for Vue 3, from [Relintio](https://relintio.com).

```bash
npm install @relintio/vue-agent
```

```ts
import { createApp } from 'vue';
import { relintio } from '@relintio/vue-agent';
import App from './App.vue';

createApp(App)
  .use(relintio, { publishableKey: 'pk_live_...' })
  .mount('#app');
```

Get a publishable key from **Dashboard → Deployment → Vue**.

## The key

This runs in your visitors' browsers, so it takes a **publishable** key
(`pk_live_…`) and nothing else. A publishable key is public by design and can do
exactly one thing: ask Relintio for a verdict on a request.

Your **licence key must never appear in frontend code**. It signs challenge
passports and request signatures — anyone holding it can walk through your WAF.
The agent refuses to start if it is given one, and says so in the console.

## Reacting to a challenge

By default the agent wraps `window.fetch`. When your own API answers `403` with
an `X-Relintio-Challenge` header, the visitor is challenged and the request is
retried once.

```vue
<script setup lang="ts">
import { useRelintioChallenge } from '@relintio/vue-agent';

const { state, frame, attrs } = useRelintioChallenge();
</script>

<template>
  <iframe
    v-if="state.isChallenging"
    ref="frame"
    :src="state.challengeUrl"
    v-bind="attrs"
    class="relintio-challenge"
  />
</template>
```

The overlay is yours to style. We hand you the state and the required iframe
attributes rather than injecting a fixed-position element into your layout.

## Front end only?

If the Vue app is the whole product and there is no server of yours to run an
agent on, ask for a verdict on load:

```ts
app.use(relintio, { publishableKey: 'pk_live_...', verifyOnMount: true });
```

Otherwise leave it off. Protection belongs at your origin, and this SDK reacting
to it is the right shape.

## Options

| Option | Default | Meaning |
| --- | --- | --- |
| `publishableKey` | — | Required. Must begin `pk_`. |
| `apiUrl` | `https://api.relintio.com/v1` | Override for staging or self-hosting. |
| `interceptFetch` | `true` | Wrap `window.fetch` to handle challenges. |
| `verifyOnMount` | `false` | Ask for a verdict on load. |
| `challengeTimeoutMs` | `120000` | Floored at 10s. |

## What happens when Relintio is unreachable

Your app keeps working. Every failure path in this agent fails open — a security
agent that blocks a page because it could not reach its control plane has turned
our outage into yours.

## API base

`https://api.relintio.com/v1`

## Licence

MIT.
