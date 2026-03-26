import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';

type Side = 'pro' | 'con';

type ResearchCard = {
  id: number;
  title: string;
  description: string;
  extract: string;
  canonicalUrl: string;
  thumbnail?: string;
};

type ArgumentItem = {
  id: string;
  side: Side;
  claim: string;
  evidence: string;
  confidence: number;
  createdAt: string;
};

type SessionData = {
  topic: string;
  argumentItems: ArgumentItem[];
  timerSeconds: number;
};

const STORAGE_KEY = 'debatekit-session-v041';

const emptySession: SessionData = {
  topic: '',
  argumentItems: [],
  timerSeconds: 90,
};

const opposingLabels: Record<Side, string> = {
  pro: 'Con',
  con: 'Pro',
};

function createId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function isArgumentItem(value: unknown): value is ArgumentItem {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const item = value as Record<string, unknown>;

  return (
    typeof item.id === 'string' &&
    (item.side === 'pro' || item.side === 'con') &&
    typeof item.claim === 'string' &&
    typeof item.evidence === 'string' &&
    typeof item.confidence === 'number' &&
    Number.isFinite(item.confidence) &&
    typeof item.createdAt === 'string'
  );
}

function isSessionData(value: unknown): value is SessionData {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const session = value as Record<string, unknown>;

  return (
    typeof session.topic === 'string' &&
    Array.isArray(session.argumentItems) &&
    session.argumentItems.every(isArgumentItem) &&
    typeof session.timerSeconds === 'number' &&
    Number.isFinite(session.timerSeconds)
  );
}

function App() {
  const [session, setSession] = useState<SessionData>(() => {
    if (typeof window === 'undefined') {
      return emptySession;
    }

    const saved = window.localStorage.getItem(STORAGE_KEY);

    if (!saved) {
      return emptySession;
    }

    try {
      return JSON.parse(saved) as SessionData;
    } catch {
      return emptySession;
    }
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [researchCards, setResearchCards] = useState<ResearchCard[]>([]);
  const [researchState, setResearchState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [researchError, setResearchError] = useState('');
  const [activeSide, setActiveSide] = useState<Side>('pro');
  const [claim, setClaim] = useState('');
  const [evidence, setEvidence] = useState('');
  const [confidence, setConfidence] = useState(70);
  const [drillSide, setDrillSide] = useState<Side>('pro');
  const [timeLeft, setTimeLeft] = useState(session.timerSeconds);
  const [drillRunning, setDrillRunning] = useState(false);
  const [currentPromptId, setCurrentPromptId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  }, [session]);

  useEffect(() => {
    setTimeLeft(session.timerSeconds);
  }, [session.timerSeconds]);

  useEffect(() => {
    if (!drillRunning) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      setTimeLeft((current) => {
        if (current <= 1) {
          window.clearInterval(timer);
          setDrillRunning(false);
          return 0;
        }

        return current - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [drillRunning]);

  const proItems = useMemo(
    () => session.argumentItems.filter((item) => item.side === 'pro'),
    [session.argumentItems],
  );
  const conItems = useMemo(
    () => session.argumentItems.filter((item) => item.side === 'con'),
    [session.argumentItems],
  );

  const opposingClaims = useMemo(() => {
    const targetSide = drillSide === 'pro' ? 'con' : 'pro';
    return session.argumentItems.filter((item) => item.side === targetSide);
  }, [drillSide, session.argumentItems]);

  const currentPrompt = useMemo(() => {
    if (opposingClaims.length === 0) {
      return null;
    }

    return (
      opposingClaims.find((item) => item.id === currentPromptId) ??
      opposingClaims[Math.floor(Math.random() * opposingClaims.length)]
    );
  }, [currentPromptId, opposingClaims]);

  async function handleResearchSearch() {
    const query = searchQuery.trim();

    if (!query) {
      return;
    }

    setResearchState('loading');
    setResearchError('');

    try {
      const searchUrl = new URL('https://en.wikipedia.org/w/rest.php/v1/search/title');
      searchUrl.searchParams.set('q', query);
      searchUrl.searchParams.set('limit', '6');

      const searchResponse = await fetch(searchUrl);

      if (!searchResponse.ok) {
        throw new Error(`Search failed with ${searchResponse.status}`);
      }

      const searchData = (await searchResponse.json()) as {
        pages?: Array<{ id: number; title: string; description?: string }>;
      };

      const pages = searchData.pages ?? [];

      const cards = await Promise.all(
        pages.map(async (page) => {
          const summaryResponse = await fetch(
            `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(page.title)}`,
          );

          if (!summaryResponse.ok) {
            throw new Error(`Summary failed for ${page.title}`);
          }

          const summaryData = (await summaryResponse.json()) as {
            extract?: string;
            description?: string;
            content_urls?: { desktop?: { page?: string } };
            thumbnail?: { source?: string };
          };

          return {
            id: page.id,
            title: page.title,
            description: summaryData.description ?? page.description ?? 'No description available',
            extract: summaryData.extract ?? 'No summary available.',
            canonicalUrl: summaryData.content_urls?.desktop?.page ?? `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title)}`,
            thumbnail: summaryData.thumbnail?.source,
          } satisfies ResearchCard;
        }),
      );

      setResearchCards(cards);
      setSession((current) => ({ ...current, topic: query }));
      setResearchState('idle');
    } catch (error) {
      setResearchState('error');
      setResearchError(error instanceof Error ? error.message : 'Research request failed');
    }
  }

  function handleAddArgument() {
    if (!claim.trim() || !evidence.trim()) {
      return;
    }

    const item: ArgumentItem = {
      id: createId(),
      side: activeSide,
      claim: claim.trim(),
      evidence: evidence.trim(),
      confidence,
      createdAt: new Date().toISOString(),
    };

    setSession((current) => ({
      ...current,
      argumentItems: [item, ...current.argumentItems],
    }));
    setClaim('');
    setEvidence('');
    setConfidence(70);
  }

  function handleDeleteArgument(id: string) {
    setSession((current) => ({
      ...current,
      argumentItems: current.argumentItems.filter((item) => item.id !== id),
    }));
  }

  function startDrill() {
    setTimeLeft(session.timerSeconds);
    setDrillRunning(true);

    if (opposingClaims.length === 0) {
      setCurrentPromptId(null);
      return;
    }

    const nextPrompt =
      opposingClaims.length === 1
        ? opposingClaims[0]
        : opposingClaims[Math.floor(Math.random() * opposingClaims.length)];

    setCurrentPromptId(nextPrompt.id);
  }

  function stopDrill() {
    setDrillRunning(false);
  }

  function exportSession() {
    const blob = new Blob([JSON.stringify(session, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'debatekit-session.json';
    link.click();
    URL.revokeObjectURL(url);
  }

  function importSession(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];

    if (!file) {
      return;
    }

    file
      .text()
      .then((text) => {
        const parsed = JSON.parse(text) as unknown;

        if (!isSessionData(parsed)) {
          throw new Error('Invalid session file');
        }

        setSession(parsed);
      })
      .catch(() => {
        window.alert('Import failed. Use a DebateKit session JSON export.');
      })
      .finally(() => {
        event.target.value = '';
      });
  }

  const totalConfidence = session.argumentItems.length
    ? Math.round(
        session.argumentItems.reduce((sum, item) => sum + item.confidence, 0) /
          session.argumentItems.length,
      )
    : 0;

  return (
    <div className="app-shell">
      <header className="hero">
        <div>
          <p className="eyebrow">Nightshift Build 041</p>
          <h1>DebateKit</h1>
          <p className="hero-copy">
            Research a topic, map both sides, and run timed rebuttal drills without losing your
            session.
          </p>
        </div>
        <div className="hero-stats">
          <div className="stat-card">
            <span>Topic</span>
            <strong>{session.topic || 'Not set'}</strong>
          </div>
          <div className="stat-card">
            <span>Claims saved</span>
            <strong>{session.argumentItems.length}</strong>
          </div>
          <div className="stat-card">
            <span>Avg confidence</span>
            <strong>{totalConfidence}%</strong>
          </div>
        </div>
      </header>

      <main className="layout-grid">
        <section className="panel research-panel">
          <div className="panel-header">
            <div>
              <p className="panel-kicker">Capability 1</p>
              <h2>Topic research</h2>
            </div>
            <span className="badge">Wikimedia API</span>
          </div>
          <div className="search-row">
            <input
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search a topic or resolution"
              aria-label="Search topic"
            />
            <button onClick={handleResearchSearch} disabled={researchState === 'loading'}>
              {researchState === 'loading' ? 'Searching...' : 'Search'}
            </button>
          </div>
          {researchState === 'error' ? <p className="error-text">{researchError}</p> : null}
          <div className="research-grid">
            {researchCards.map((card) => (
              <article className="research-card" key={card.id}>
                {card.thumbnail ? <img src={card.thumbnail} alt="" /> : null}
                <div className="research-content">
                  <div>
                    <p className="card-description">{card.description}</p>
                    <h3>{card.title}</h3>
                  </div>
                  <p>{card.extract}</p>
                  <a href={card.canonicalUrl} target="_blank" rel="noreferrer">
                    Open source
                  </a>
                </div>
              </article>
            ))}
            {researchCards.length === 0 ? (
              <div className="empty-state">
                Search Wikipedia-backed topics to seed your debate prep.
              </div>
            ) : null}
          </div>
        </section>

        <section className="panel board-panel">
          <div className="panel-header">
            <div>
              <p className="panel-kicker">Capability 2</p>
              <h2>Argument board</h2>
            </div>
            <span className="badge">Local persistence</span>
          </div>
          <div className="form-grid">
            <div className="side-toggle">
              <button
                className={activeSide === 'pro' ? 'active' : ''}
                onClick={() => setActiveSide('pro')}
              >
                Pro
              </button>
              <button
                className={activeSide === 'con' ? 'active' : ''}
                onClick={() => setActiveSide('con')}
              >
                Con
              </button>
            </div>
            <input
              value={claim}
              onChange={(event) => setClaim(event.target.value)}
              placeholder="Claim"
              aria-label="Claim"
            />
            <textarea
              value={evidence}
              onChange={(event) => setEvidence(event.target.value)}
              placeholder="Evidence or warrant"
              aria-label="Evidence"
              rows={4}
            />
            <label className="slider-label">
              Confidence score
              <div className="slider-row">
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={confidence}
                  onChange={(event) => setConfidence(Number(event.target.value))}
                />
                <span>{confidence}%</span>
              </div>
            </label>
            <button onClick={handleAddArgument}>Add to board</button>
          </div>
          <div className="board-grid">
            <div className="argument-column">
              <div className="column-header">
                <h3>Pro</h3>
                <span>{proItems.length}</span>
              </div>
              {proItems.map((item) => (
                <article className="argument-card pro-card" key={item.id}>
                  <div className="argument-topline">
                    <strong>{item.claim}</strong>
                    <button onClick={() => handleDeleteArgument(item.id)}>Delete</button>
                  </div>
                  <p>{item.evidence}</p>
                  <div className="argument-meta">
                    <span>{item.confidence}% confidence</span>
                    <span>{new Date(item.createdAt).toLocaleDateString()}</span>
                  </div>
                </article>
              ))}
              {proItems.length === 0 ? <div className="empty-state">No pro claims yet.</div> : null}
            </div>
            <div className="argument-column">
              <div className="column-header">
                <h3>Con</h3>
                <span>{conItems.length}</span>
              </div>
              {conItems.map((item) => (
                <article className="argument-card con-card" key={item.id}>
                  <div className="argument-topline">
                    <strong>{item.claim}</strong>
                    <button onClick={() => handleDeleteArgument(item.id)}>Delete</button>
                  </div>
                  <p>{item.evidence}</p>
                  <div className="argument-meta">
                    <span>{item.confidence}% confidence</span>
                    <span>{new Date(item.createdAt).toLocaleDateString()}</span>
                  </div>
                </article>
              ))}
              {conItems.length === 0 ? <div className="empty-state">No con claims yet.</div> : null}
            </div>
          </div>
        </section>

        <section className="panel drill-panel">
          <div className="panel-header">
            <div>
              <p className="panel-kicker">Capability 3</p>
              <h2>Rebuttal drill</h2>
            </div>
            <span className="badge">Timed prompts</span>
          </div>
          <div className="drill-controls">
            <div className="side-toggle">
              <button
                className={drillSide === 'pro' ? 'active' : ''}
                onClick={() => setDrillSide('pro')}
              >
                I defend Pro
              </button>
              <button
                className={drillSide === 'con' ? 'active' : ''}
                onClick={() => setDrillSide('con')}
              >
                I defend Con
              </button>
            </div>
            <label className="slider-label">
              Timer length
              <div className="slider-row">
                <input
                  type="range"
                  min="30"
                  max="180"
                  step="15"
                  value={session.timerSeconds}
                  onChange={(event) =>
                    setSession((current) => ({
                      ...current,
                      timerSeconds: Number(event.target.value),
                    }))
                  }
                />
                <span>{session.timerSeconds}s</span>
              </div>
            </label>
          </div>
          <div className="drill-card">
            <p className="prompt-label">Random opposing claim</p>
            <h3>
              {currentPrompt
                ? `${opposingLabels[drillSide]} prompt: ${currentPrompt.claim}`
                : 'Add claims on the opposite side to generate prompts.'}
            </h3>
            <p>{currentPrompt?.evidence ?? 'Your board powers the drill prompts.'}</p>
            <div className="drill-footer">
              <div className="timer-badge">{timeLeft}s</div>
              <div className="button-row">
                <button onClick={startDrill} disabled={opposingClaims.length === 0}>
                  {drillRunning ? 'Shuffle prompt' : 'Start drill'}
                </button>
                <button className="secondary-button" onClick={stopDrill} disabled={!drillRunning}>
                  Stop
                </button>
              </div>
            </div>
          </div>
        </section>

        <section className="panel data-panel">
          <div className="panel-header">
            <div>
              <p className="panel-kicker">Capability 4</p>
              <h2>Session transfer</h2>
            </div>
            <span className="badge">JSON import/export</span>
          </div>
          <p className="panel-copy">
            Save your board and drill settings as JSON, or reload a prior prep session instantly.
          </p>
          <div className="button-row">
            <button onClick={exportSession}>Export JSON</button>
            <button
              className="secondary-button"
              onClick={() => fileInputRef.current?.click()}
            >
              Import JSON
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              onChange={importSession}
              hidden
            />
          </div>
        </section>
      </main>
    </div>
  );
}

export default App;
