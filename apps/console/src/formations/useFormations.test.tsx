// The Formations layer's keep rule (F-475-5a): asked once, dropped when off, nothing of one
// workspace in another, one formation's failure its own. Made-up records only.

import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { FakeHost } from '../pipelines/testHost';
import type { FormationsSource, Tone } from './answer';
import { madeUpFormationsSource } from './madeUp';
import { FORMATIONS_SOURCE, FORMATION_ZONES_SOURCE } from './mapLayer';
import { useFormations } from './useFormations';

interface Asked {
  key: string;
  signal: AbortSignal;
  resolve: (a: unknown) => void;
  reject: (e: unknown) => void;
}

/** A source the test answers by hand. */
function held() {
  const asked: Asked[] = [];
  const source: FormationsSource = {
    madeUp: true,
    formation: (key, signal) =>
      new Promise((resolve, reject) => {
        asked.push({ key, signal, resolve, reject });
      }),
  };
  const made = madeUpFormationsSource();
  const answer = async (i: number) => {
    const a = asked[i];
    if (!a) throw new Error('nothing asked');
    const real = await made.formation(a.key, new AbortController().signal);
    act(() => {
      a.resolve(real);
    });
  };
  return { source, asked, answer };
}

const keysAsked = (asked: Asked[]) => asked.map((a) => a.key);

function setup() {
  const host = new FakeHost();
  const h = held();
  const props = {
    on: true,
    shown: ['duvernay'] as readonly string[],
    zones: true,
    tone: 'light' as Tone,
    space: 'w1',
  };
  const view = renderHook(
    (p: typeof props) => useFormations(host, h.source, p.on, p.shown, p.zones, p.tone, p.space),
    {
      initialProps: props,
    },
  );
  return { host, ...h, view, props };
}

describe('the Formations layer’s keep rule (F-475-5a)', () => {
  it('asks for nothing and draws nothing while off', () => {
    const s = setup();
    s.view.rerender({ ...s.props, on: false });
    expect(s.view.result.current.state).toEqual({ phase: 'off' });
    const before = s.asked.length;
    s.view.rerender({ ...s.props, on: false, shown: ['duvernay', 'montney'] });
    expect(s.asked.length).toBe(before);
  });

  it('asks once for each formation on, and not again for one already held', async () => {
    const s = setup();
    expect(keysAsked(s.asked)).toEqual(['duvernay']);
    await s.answer(0);
    s.view.rerender({ ...s.props, shown: ['duvernay', 'montney'] });
    expect(keysAsked(s.asked)).toEqual(['duvernay', 'montney']);
    s.view.rerender({ ...s.props, shown: ['duvernay', 'montney'], zones: false });
    s.view.rerender({ ...s.props, shown: ['duvernay', 'montney'], tone: 'satellite' });
    expect(s.asked).toHaveLength(2);
  });

  it('draws a formation once its answer comes, and its zones only while the switch is on', async () => {
    const s = setup();
    await s.answer(0);
    await waitFor(() => {
      expect(s.host.features(FORMATIONS_SOURCE)).toHaveLength(1);
    });
    expect(s.host.features(FORMATION_ZONES_SOURCE)).toHaveLength(3);
    s.view.rerender({ ...s.props, zones: false });
    expect(s.host.features(FORMATION_ZONES_SOURCE)).toHaveLength(0);
    expect(s.host.features(FORMATIONS_SOURCE)).toHaveLength(1);
    expect(s.asked).toHaveLength(1);
  });

  it('switching a formation off stops its ask and drops its answer; a late answer is not drawn', async () => {
    const s = setup();
    s.view.rerender({ ...s.props, shown: ['duvernay', 'montney'] });
    await s.answer(0);
    const montney = s.asked[1];
    s.view.rerender({ ...s.props, shown: ['duvernay'] });
    expect(montney?.signal.aborted).toBe(true);
    await s.answer(1);
    await waitFor(() => {
      expect(s.host.features(FORMATIONS_SOURCE)).toHaveLength(1);
    });
    s.view.rerender({ ...s.props, shown: [] });
    await waitFor(() => {
      expect(s.host.features(FORMATIONS_SOURCE)).toHaveLength(0);
    });
    // Switched on again: asked for afresh, nothing kept.
    s.view.rerender({ ...s.props, shown: ['duvernay'] });
    expect(keysAsked(s.asked)).toEqual(['duvernay', 'montney', 'duvernay']);
  });

  it('switching the layer off stops every ask and clears the map', async () => {
    const s = setup();
    await s.answer(0);
    s.view.rerender({ ...s.props, shown: ['duvernay', 'montney'] });
    s.view.rerender({ ...s.props, on: false, shown: ['duvernay', 'montney'] });
    expect(s.asked[1]?.signal.aborted).toBe(true);
    expect(s.host.features(FORMATIONS_SOURCE)).toHaveLength(0);
    expect(s.view.result.current.state).toEqual({ phase: 'off' });
  });

  it('keeps nothing of one workspace in another with the same settings (D1-02)', async () => {
    const s = setup();
    s.view.rerender({ ...s.props, space: 'w2' });
    expect(s.asked[0]?.signal.aborted).toBe(true);
    expect(s.asked).toHaveLength(2);
    // The first workspace's late answer arrives: it is not drawn, not kept.
    await s.answer(0);
    expect(s.host.features(FORMATIONS_SOURCE)).toHaveLength(0);
    const state = s.view.result.current.state;
    expect(state.phase === 'on' && state.items.duvernay?.phase).toBe('loading');
    await s.answer(1);
    await waitFor(() => {
      expect(s.host.features(FORMATIONS_SOURCE)).toHaveLength(1);
    });
  });

  it('fails one formation alone, and Try again asks for that one', async () => {
    const s = setup();
    s.view.rerender({ ...s.props, shown: ['duvernay', 'montney'] });
    await s.answer(0);
    act(() => {
      s.asked[1]?.reject(new Error('refused'));
    });
    await waitFor(() => {
      const st = s.view.result.current.state;
      expect(st.phase === 'on' && st.items.montney?.phase).toBe('failed');
    });
    expect(s.host.features(FORMATIONS_SOURCE)).toHaveLength(1);
    act(() => {
      s.view.result.current.retry('montney');
    });
    expect(keysAsked(s.asked)).toEqual(['duvernay', 'montney', 'montney']);
    const st = s.view.result.current.state;
    expect(st.phase === 'on' && st.items.montney?.phase).toBe('loading');
  });

  it('refuses an answer that is not valid as that formation’s failure, drawing none of it', async () => {
    const s = setup();
    act(() => {
      s.asked[0]?.resolve({
        outline: [
          [
            [
              [0, 0],
              [1, 1],
            ],
          ],
        ],
        zones: null,
        zonesDate: null,
      });
    });
    await waitFor(() => {
      const st = s.view.result.current.state;
      expect(st.phase === 'on' && st.items.duvernay?.phase).toBe('failed');
    });
    expect(s.host.features(FORMATIONS_SOURCE)).toHaveLength(0);
  });

  it('draws what is kept after a style load, asking for nothing, in the new colours', async () => {
    const s = setup();
    await s.answer(0);
    await waitFor(() => {
      expect(s.host.features(FORMATIONS_SOURCE)).toHaveLength(1);
    });
    s.view.rerender({ ...s.props, tone: 'satellite' });
    s.host.restyle();
    expect(s.host.features(FORMATIONS_SOURCE)).toHaveLength(1);
    expect(s.asked).toHaveLength(1);
  });

  it('says it waits while there is no map, and clears the map on unmount', async () => {
    const h = held();
    const none = renderHook(() =>
      useFormations(null, h.source, true, ['duvernay'], true, 'light', 'w1'),
    );
    expect(none.result.current.state).toEqual({ phase: 'no-map' });
    expect(h.asked).toHaveLength(0);
    const s = setup();
    await s.answer(0);
    s.view.unmount();
    expect(s.host.features(FORMATIONS_SOURCE)).toHaveLength(0);
  });

  it('publishes a late answer against what is wanted now, keeping an answer that came first (F-475-5a-BOT-01)', async () => {
    const s = setup();
    s.view.rerender({ ...s.props, shown: ['duvernay', 'montney'] });
    // Montney's answer comes first, then Duvernay's, whose ask began before Montney was wanted.
    await s.answer(1);
    await s.answer(0);
    await waitFor(() => {
      expect(s.host.features(FORMATIONS_SOURCE)).toHaveLength(2);
    });
    const st = s.view.result.current.state;
    expect(st.phase === 'on' && [st.items.duvernay?.phase, st.items.montney?.phase]).toEqual([
      'ready',
      'ready',
    ]);
  });

  it('shows nothing of the last workspace’s answers on the first render of the next (F-475-5b-D1-03)', async () => {
    const host = new FakeHost();
    const h = held();
    // What every render saw, by workspace: the first render of the next must hold no ready answer.
    const seen: { space: string; phase: string | undefined }[] = [];
    const view = renderHook(
      (space: string) => {
        const r = useFormations(host, h.source, true, ['duvernay'], true, 'light', space);
        seen.push({
          space,
          phase: r.state.phase === 'on' ? r.state.items.duvernay?.phase : undefined,
        });
        return r;
      },
      { initialProps: 'w1' },
    );
    await h.answer(0);
    await waitFor(() => {
      expect(seen.at(-1)?.phase).toBe('ready');
    });
    const before = seen.length;
    view.rerender('w2');
    const first = seen[before];
    expect(first?.space).toBe('w2');
    expect(first?.phase).not.toBe('ready');
    await h.answer(1);
    await waitFor(() => {
      expect(seen.at(-1)).toEqual({ space: 'w2', phase: 'ready' });
    });
  });
});
