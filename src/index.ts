import {
  RelintioAgent,
  type RelintioConfig,
  type RelintioState,
  type RelintioVerdict,
} from '@relintio/browser-core';
import {
  type App,
  type InjectionKey,
  type Ref,
  inject,
  onScopeDispose,
  ref,
  shallowRef,
} from 'vue';

export type { RelintioConfig, RelintioState, RelintioVerdict };

/** What `useRelintio()` hands back. */
export interface RelintioComposable {
  /** Reactive agent state: challenge status, last verdict, resolved count. */
  state: Ref<RelintioState>;

  /** Present a challenge and resolve when the visitor passes it. */
  challenge: (url: string) => Promise<void>;

  /** Ask for a verdict on the current view. Fails open, always. */
  verify: () => Promise<RelintioVerdict | null>;

  /** The agent, for the rare case a component needs it directly. */
  agent: RelintioAgent;
}

const RELINTIO_KEY: InjectionKey<RelintioComposable> = Symbol('relintio');

/**
 * A Vue agent, which is the browser agent with a `ref` around it.
 *
 * Every rule that matters — the publishable-key refusal, the `http`/`https`
 * check on a challenge URL, the three-part `postMessage` validation, the
 * ten-second timeout floor, failing open on every error — lives in
 * `@relintio/browser-core` and is shared with the React, Svelte, Angular and
 * Expo SDKs. This file contains no security decisions, which is the point:
 * five copies of those rules is five chances to get one of them wrong, and the
 * one that matters most is a licence key reaching a visitor's browser.
 */
class VueAgent extends RelintioAgent {
  protected agentKind(): string {
    return 'vue';
  }
}

export interface RelintioPluginOptions extends RelintioConfig {
  /**
   * Wrap `window.fetch` so a 403 carrying `X-Relintio-Challenge` from your own
   * API presents the challenge and retries once. On by default: it is the
   * shape most apps want, where protection lives at your origin and the front
   * end reacts to it.
   */
  interceptFetch?: boolean;
}

/**
 * Install Relintio.
 *
 * ```ts
 * import { createApp } from 'vue';
 * import { relintio } from '@relintio/vue-agent';
 *
 * createApp(App).use(relintio, { publishableKey: 'pk_live_...' }).mount('#app');
 * ```
 */
export const relintio = {
  install(app: App, options: RelintioPluginOptions) {
    const agent = new VueAgent(options);

    // A refused key is not an error to throw. Throwing here takes the customer's
    // whole application down over our configuration problem, which is a worse
    // outcome than running unprotected and saying so loudly in the console.
    if (!agent.isUsable()) {
      return;
    }

    const state = shallowRef(agent.getState());
    const stop = agent.subscribe((next) => {
      state.value = next;
    });

    const restoreFetch = options.interceptFetch === false ? null : agent.interceptFetch();

    const api: RelintioComposable = {
      state,
      agent,
      challenge: (url: string) => agent.challenge(url),
      verify: () => agent.verify(),
    };

    app.provide(RELINTIO_KEY, api);
    app.config.globalProperties.$relintio = api;

    if (options.verifyOnMount) {
      void agent.verify();
    }

    const originalUnmount = app.unmount.bind(app);
    app.unmount = () => {
      restoreFetch?.();
      stop();
      agent.dispose();
      originalUnmount();
    };
  },
};

/**
 * Use the agent from a component.
 *
 * Throws when the plugin was never installed, because a component asking for
 * protection that is not there should say so at development time rather than
 * silently render unprotected.
 */
export function useRelintio(): RelintioComposable {
  const api = inject(RELINTIO_KEY);

  if (!api) {
    throw new Error(
      '[Relintio] useRelintio() was called without the plugin installed. ' +
        "Add `app.use(relintio, { publishableKey: 'pk_live_...' })` before mounting.",
    );
  }

  return api;
}

/**
 * The challenge overlay, as a render-ready descriptor.
 *
 * Returned as data rather than as a component so the host app owns the markup
 * and the styling — a fixed-position iframe injected by a dependency is a
 * layout bug waiting to happen in somebody else's design system. Bind
 * `attrs` to an `<iframe>` and call `onMessage` from a `message` listener.
 */
export function useRelintioChallenge() {
  const { state, agent } = useRelintio();
  const frame = ref<HTMLIFrameElement | null>(null);

  const onMessage = (event: MessageEvent) => {
    if (agent.isChallengeSuccess(event, frame.value?.contentWindow)) {
      agent.resolveChallenge();
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('message', onMessage);
    onScopeDispose(() => window.removeEventListener('message', onMessage));
  }

  return {
    state,
    frame,
    attrs: {
      // No `allow-top-navigation`: a challenge page must not be able to move
      // the visitor off the site it is protecting.
      sandbox: 'allow-forms allow-scripts allow-same-origin',
      referrerpolicy: 'no-referrer' as const,
      title: 'Security check',
    },
  };
}
