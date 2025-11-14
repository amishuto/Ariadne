import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Card, Position, Prefs } from '@context-compass/engine';
import { Compass } from './compass';

const sendMessage = <T,>(message: unknown): Promise<T> =>
  new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      const err = chrome.runtime.lastError;
      if (err) {
        reject(err);
        return;
      }
      resolve(response as T);
    });
  });

type StructureSnapshot = {
  entities: Array<{ id?: string; name?: string }>;
  events: Array<{ id?: string; summary?: string }>;
  task?: { goal?: string };
};

type HudState = {
  indicator: 'safe' | 'warn' | 'alert';
  position: Position | null;
  badges: string[];
  cards: { purpose: Card[]; counter: Card[]; evidence: Card[] };
  prefs: Prefs;
  structure?: StructureSnapshot;
};

export const PopupApp = () => {
  const [state, setState] = useState<HudState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = () =>
    sendMessage<HudState>({ type: 'REQUEST_HUD_STATE' })
      .then(setState)
      .catch(() => setError('データ取得に失敗しました'));

  useEffect(() => {
    refresh();
  }, []);

  if (!state) {
    return (
      <div style={{ padding: 24 }}>
        {error ?? '読み込み中...'}
      </div>
    );
  }

  return (
    <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <header>
        <h2 style={{ margin: 0 }}>Context Compass</h2>
        <small style={{ color: '#94a3b8' }}>指標: {state.indicator.toUpperCase()}</small>
      </header>
      <Compass position={state.position} />
      <BadgeList badges={state.badges} />
      <CardTabs cards={state.cards} />
      {state.structure && <StructureView data={state.structure} />}
      <button style={{ marginTop: 'auto' }} onClick={refresh}>
        更新
      </button>
    </div>
  );
};

export const BadgeList = ({ badges }: { badges: string[] }) => (
  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
    {badges.length === 0 && <span style={{ color: '#94a3b8' }}>バッジなし</span>}
    {badges.map((badge) => (
      <span key={badge} style={{ background: '#1f2937', padding: '2px 8px', borderRadius: 999 }}>{badge}</span>
    ))}
  </div>
);

export const CardTabs = ({ cards }: { cards: HudState['cards'] }) => {
  const [tab, setTab] = useState<'purpose' | 'counter' | 'evidence'>('purpose');
  const labels = { purpose: '目的', counter: '反証', evidence: '証拠' } as const;
  const current = cards[tab];
  return (
    <section>
      <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
        {(Object.keys(labels) as Array<keyof typeof labels>).map((key) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            style={{
              flex: 1,
              padding: 6,
              borderRadius: 8,
              border: '1px solid #1f2937',
              background: tab === key ? '#1e293b' : 'transparent',
              color: '#e2e8f0'
            }}
          >
            {labels[key]}
          </button>
        ))}
      </div>
      {current.map((card) => (
        <article key={card.id} style={{ border: '1px solid #1f2937', borderRadius: 12, padding: 10, marginBottom: 10 }}>
          <strong>{card.title}</strong>
          <div style={{ fontSize: 12, color: '#94a3b8', margin: '4px 0' }}>{card.summary[0]}</div>
          <details>
            <summary>内訳</summary>
            <ul>
              {Object.entries(card.breakdown).map(([key, value]) => (
                <li key={key}>
                  {key}: {value}
                </li>
              ))}
            </ul>
            <div style={{ fontSize: 12, color: '#cbd5f5' }}>{card.reason}</div>
          </details>
        </article>
      ))}
    </section>
  );
};

export const StructureView = ({ data }: { data: StructureSnapshot }) => (
  <section style={{ borderTop: '1px solid #1f2937', paddingTop: 8 }}>
    <h4 style={{ margin: '4px 0' }}>構造スナップ</h4>
    <div style={{ fontSize: 12 }}>
      <strong>Entities:</strong> {data.entities?.slice(0, 3).map((entity) => entity.name).join(', ')}
    </div>
    <div style={{ fontSize: 12 }}>
      <strong>Events:</strong> {data.events?.length ?? 0}
    </div>
    <div style={{ fontSize: 12 }}>
      <strong>Task:</strong> {data.task?.goal}
    </div>
  </section>
);

const root = createRoot(document.getElementById('root')!);
root.render(<PopupApp />);
