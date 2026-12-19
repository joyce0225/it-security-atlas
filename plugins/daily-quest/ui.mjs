/**
 * Browser UI Plugin for `daily-quest` (`atlasApi: 1`).
 * Duolingo-style Daily Micro-Quest, Local-TZ Streaks, Hearts, XP Ladder, Role-Track Focus,
 * Spaced-Repetition Flashcards, 7-Layer SVG Mastery Rings, Badges, and SaaS Team Weekly Digest.
 */

import {
  ROLE_TRACKS,
  normalizeRoleTrack,
  createDefaultProgress,
  sanitizeRestoredProgress,
  getTodayKey,
  shiftDateKey,
  computeLevelInfo,
  generateDailyQuest,
  recordDailyQuestCompletion,
  recordSrsReview,
  getReviewQueue,
  buildShareCard,
  buildWeeklyTeamDigest,
  computeReadinessStats,
} from './backend.mjs';

const STORAGE_KEY = 'it-security-atlas:progress:v1';

function esc(s) {
  return String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function loadLocalProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...createDefaultProgress(), ...JSON.parse(raw) } : createDefaultProgress();
  } catch {
    return createDefaultProgress();
  }
}

function formatCountdownToLocalMidnight() {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  const diffSec = Math.max(0, Math.floor((next.getTime() - now.getTime()) / 1000));
  const h = String(Math.floor(diffSec / 3600)).padStart(2, '0');
  const m = String(Math.floor((diffSec % 3600) / 60)).padStart(2, '0');
  const s = String(diffSec % 60).padStart(2, '0');
  return `${h}h ${m}m ${s}s`;
}

function renderMasteryRing(pct, color) {
  const r = 24;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - Math.max(0, Math.min(100, pct)) / 100);
  return `
    <svg class="dq-ring" viewBox="0 0 60 60" width="56" height="56" aria-hidden="true">
      <circle cx="30" cy="30" r="${r}" fill="none" stroke="var(--meter-track)" stroke-width="5"/>
      <circle class="dq-ring-fg" cx="30" cy="30" r="${r}" fill="none" stroke="${color}" stroke-width="5"
        stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"
        transform="rotate(-90 30 30)"/>
      <text x="30" y="34" text-anchor="middle" fill="var(--text-strong)" font-size="11.5" font-weight="800" font-family="var(--mono)">${pct}%</text>
    </svg>
  `;
}

export function activate(ctx) {
  return {
    mount(container, initialContext) {
      let currentCtx = initialContext;
      let progress = currentCtx?.progress ? { ...createDefaultProgress(), ...currentCtx.progress } : loadLocalProgress();
      progress.roleTrack = normalizeRoleTrack(progress.roleTrack);
      let subTab = 'quest'; // quest | srs | team
      let dateKey = getTodayKey();
      let bonusSeedIndex = 0;

      // Active quiz session state
      let qIndex = 0;
      let hearts = 3;
      let combo = 0;
      let answeredOption = null;
      let sessionResults = [];
      let missedTermIds = [];
      let justCompleted = false;
      let copiedToast = '';

      // Active SRS flashcard state
      let srsFlipped = false;
      let srsIndex = 0;

      let countdownTimer = null;

      function persistProgress(next) {
        progress = next;
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
        } catch {
          // ignore storage quota
        }
        ctx.host?.call?.('saveProgress', progress);
      }

      function getCurrentQuest(ds) {
        const activeTrack = normalizeRoleTrack(progress.roleTrack);
        const key = bonusSeedIndex === 0 ? dateKey : `${dateKey}-bonus-${bonusSeedIndex}`;
        return generateDailyQuest(ds, key, activeTrack);
      }

      function startCountdown() {
        if (countdownTimer) clearInterval(countdownTimer);
        countdownTimer = setInterval(() => {
          const el = container.querySelector('[data-dq-countdown]');
          if (el) el.textContent = formatCountdownToLocalMidnight();
        }, 1000);
      }

      function render() {
        const ds = currentCtx?.dataset;
        if (!ds) return;
        const bookmarks = currentCtx?.bookmarks || {};
        dateKey = getTodayKey();
        const activeTrack = normalizeRoleTrack(progress.roleTrack);
        const activeTrackMeta = ROLE_TRACKS.find(t => t.id === activeTrack) || ROLE_TRACKS[0];

        const level = computeLevelInfo(progress.xp || 0);
        const todayXp = progress.todayDate === dateKey ? (progress.todayXp || 0) : 0;
        const goalPct = Math.min(100, Math.round((todayXp / Math.max(1, progress.dailyGoalXp || 100)) * 100));
        const completedSet = new Set(progress.completedDates || []);
        const last7Days = Array.from({ length: 7 }, (_, i) => {
          const dk = shiftDateKey(dateKey, i - 6);
          const dayName = new Date(`${dk}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
          return { dk, dayName, done: completedSet.has(dk), isToday: dk === dateKey };
        });

        const quest = getCurrentQuest(ds);
        const rawTodayRecord = progress.dailyHistory?.[dateKey] || null;
        const sameTrackCompleted = Boolean(
          bonusSeedIndex === 0 &&
          rawTodayRecord &&
          (!rawTodayRecord.roleTrack || normalizeRoleTrack(rawTodayRecord.roleTrack) === activeTrack)
        );
        const todayRecord = sameTrackCompleted ? rawTodayRecord : null;
        const reviewQueue = getReviewQueue(ds, progress, bookmarks, dateKey, 10);
        const readiness = computeReadinessStats(ds, progress, bookmarks);
        const digestMd = buildWeeklyTeamDigest(ds, dateKey, activeTrack);

        const activeQuestion = quest.questions[qIndex] || null;
        const quizFinished = Boolean(todayRecord) || (qIndex >= quest.questions.length && quest.questions.length > 0);
        const finalResults = todayRecord ? todayRecord.results : sessionResults;
        const finalXp = todayRecord ? todayRecord.xpEarned : sessionResults.filter(Boolean).length * 20;
        const shareText = buildShareCard({
          dateKey,
          results: finalResults,
          streak: progress.streak || 1,
          xpEarned: finalXp,
          rankTitle: level.title,
        });

        const activeSrs = reviewQueue[srsIndex % Math.max(1, reviewQueue.length)] || null;

        container.innerHTML = `
          <div class="dq-root">
            <!-- Gamified Habit Header -->
            <section class="dq-hero">
              <div class="dq-hero-left">
                <div class="dq-streak-pill ${progress.streak > 0 ? 'lit' : ''}">
                  <span class="dq-flame">🔥</span>
                  <div>
                    <strong class="dq-streak-num">${progress.streak || 0}-Day Streak</strong>
                    <span>Best: ${progress.bestStreak || 0}d · ❄️ ${progress.streakFreezes ?? 1} Freeze${(progress.streakFreezes ?? 1) === 1 ? '' : 's'}</span>
                  </div>
                </div>

                <div class="dq-rank-box">
                  <div class="dq-rank-top">
                    <span>${level.icon} <strong>Lv.${level.level} ${esc(level.title)}</strong></span>
                    <span class="dq-mono">⚡ ${progress.xp || 0} XP ${level.xpToNext > 0 ? `(${level.xpToNext} to Lv.${level.level + 1})` : 'MAX'}</span>
                  </div>
                  <div class="dq-xp-track"><div class="dq-xp-fill" style="width:${level.progressPct}%"></div></div>
                  <div class="dq-goal-line">
                    <span>Daily Goal: <strong>${todayXp} / ${progress.dailyGoalXp || 100} XP</strong> (${goalPct}%)</span>
                    <span>Next Local Drop (${esc(dateKey)}): <strong class="dq-mono" data-dq-countdown>${formatCountdownToLocalMidnight()}</strong></span>
                  </div>
                </div>
              </div>

              <div class="dq-week-strip" aria-label="7-Day Habit Calendar">
                ${last7Days.map(d => `
                  <div class="dq-day ${d.done ? 'done' : ''} ${d.isToday ? 'today' : ''}">
                    <span class="dq-day-dot">${d.done ? '🔥' : d.isToday ? '●' : ''}</span>
                    <span class="dq-day-label">${d.dayName}</span>
                  </div>
                `).join('')}
              </div>
            </section>

            <!-- Role Track Filter Bar -->
            <section class="dq-role-bar" aria-label="Daily Quest Role Track">
              <div class="dq-role-head">
                <span class="dq-role-label">🎯 Role Track Focus:</span>
                <span class="dq-muted">${esc(activeTrackMeta.desc)} (${quest.matchedTermCount} matching mechanisms)</span>
              </div>
              <div class="dq-role-pills">
                ${ROLE_TRACKS.map(rt => `
                  <button
                    type="button"
                    class="dq-role-pill ${activeTrack === rt.id ? 'active' : ''}"
                    data-role-track="${esc(rt.id)}"
                    aria-pressed="${activeTrack === rt.id ? 'true' : 'false'}"
                  >${rt.icon} ${esc(rt.label)}</button>
                `).join('')}
              </div>
            </section>

            <!-- Sub-navigation Tabs -->
            <div class="dq-subtabs">
              <button class="dq-subtab ${subTab === 'quest' ? 'active' : ''}" data-dq-tab="quest">
                🔥 Today’s 3-Min Quest ${todayRecord ? '✓' : `(${quest.questions.length} Qs)`}
              </button>
              <button class="dq-subtab ${subTab === 'srs' ? 'active' : ''}" data-dq-tab="srs">
                🧠 Spaced Review (${reviewQueue.length} Due)
              </button>
              <button class="dq-subtab ${subTab === 'team' ? 'active' : ''}" data-dq-tab="team">
                🏢 Readiness, Badges &amp; Team Digest (${readiness.readinessScore}/100)
              </button>
            </div>

            ${copiedToast ? `<div class="dq-toast">${esc(copiedToast)}</div>` : ''}

            <!-- TAB 1: DUOLINGO DAILY MICRO-QUEST -->
            ${subTab === 'quest' ? `
              <section class="dq-card dq-quest-card">
                <div class="dq-deck-strip" aria-label="Queued quest cards for selected role track">
                  <span class="dq-deck-label">${activeTrackMeta.icon} ${esc(activeTrackMeta.label)} Deck:</span>
                  ${quest.questions.map((q, i) => `
                    <span class="dq-deck-chip ${i === qIndex && !quizFinished ? 'is-current' : i < sessionResults.length ? (sessionResults[i] ? 'is-ok' : 'is-miss') : ''}">
                      ${i + 1}. ${esc(String(q.termName || q.termId).split('(')[0].trim())}
                    </span>
                  `).join('')}
                </div>

                ${quizFinished ? `
                  <div class="dq-celebrate ${justCompleted ? 'burst' : ''}">
                    ${justCompleted ? '<div class="dq-confetti" aria-hidden="true"><span>🎉</span><span>⚡</span><span>🔥</span><span>🛡️</span><span>✨</span></div>' : ''}
                    <div class="dq-celeb-badge">${finalResults.every(Boolean) ? '💎 FLAWLESS DAILY QUEST' : '🔥 DAILY QUEST COMPLETE'}</div>
                    <h2>${finalResults.filter(Boolean).length} / ${finalResults.length} Correct · +${finalXp} XP</h2>
                    <p class="dq-muted">Your streak is protected for <strong>${dateKey}</strong>. Come back after local midnight for tomorrow’s fresh 5-question drop—or switch role tracks / sharpen weak terms in Spaced Review.</p>
                    <div class="dq-result-grid">
                      ${finalResults.map(ok => `<span class="dq-tile ${ok ? 'ok' : 'miss'}">${ok ? '✓' : '✕'}</span>`).join('')}
                    </div>
                    <pre class="dq-share-box"><code>${esc(shareText)}</code></pre>
                    <div class="dq-celeb-actions">
                      <button class="dq-btn-primary" data-copy-share="1">📋 Copy Shareable Score Card</button>
                      <button class="dq-btn" data-bonus-round="1">⚡ Play Endless Bonus Round</button>
                      <button class="dq-btn" data-dq-tab="srs">🧠 Review Weak Terms</button>
                    </div>
                  </div>
                ` : activeQuestion ? `
                  <div class="dq-quiz-top">
                    <div class="dq-seg-bar">
                      ${quest.questions.map((_q, i) => {
                        const res = sessionResults[i];
                        const cls = i < sessionResults.length ? (res ? 'ok' : 'miss') : i === qIndex ? 'cur' : '';
                        return `<div class="dq-seg ${cls}"></div>`;
                      }).join('')}
                    </div>
                    <div class="dq-vitals">
                      <span class="dq-hearts" title="Remaining Hearts">${'❤️'.repeat(Math.max(0, hearts))}${'🖤'.repeat(Math.max(0, 3 - hearts))}</span>
                      ${combo >= 2 ? `<span class="dq-combo">🔥 ${combo}x Combo</span>` : ''}
                      <span class="dq-mono dq-muted">Q${qIndex + 1}/${quest.questions.length}</span>
                    </div>
                  </div>

                  <div class="dq-q-meta">
                    <span class="dq-q-badge">${esc(activeQuestion.badge)}</span>
                    <span class="dq-q-type">${esc(activeQuestion.type)}</span>
                    <span class="dq-track-tag">${activeTrackMeta.icon} ${esc(activeTrackMeta.label)}</span>
                    ${bonusSeedIndex > 0 ? '<span class="dq-q-bonus">BONUS ROUND</span>' : ''}
                  </div>

                  <h3 class="dq-prompt">${esc(activeQuestion.prompt)}</h3>
                  <blockquote class="dq-clue">${esc(activeQuestion.clue)}</blockquote>

                  <div class="dq-options">
                    ${activeQuestion.options.map((opt, idx) => {
                      const key = String.fromCharCode(65 + idx);
                      let cls = 'dq-option';
                      if (answeredOption) {
                        if (opt.id === activeQuestion.correctId) cls += ' is-correct';
                        else if (opt.id === answeredOption) cls += ' is-wrong';
                      }
                      return `
                        <button class="${cls}" data-dq-answer="${esc(opt.id)}" ${answeredOption ? 'disabled' : ''}>
                          <span class="dq-opt-key">${key}</span>
                          <span class="dq-opt-label">${esc(opt.label)}</span>
                        </button>
                      `;
                    }).join('')}
                  </div>

                  ${answeredOption ? `
                    <div class="dq-feedback ${answeredOption === activeQuestion.correctId ? 'ok' : 'wrong'}">
                      <div>
                        <strong>${answeredOption === activeQuestion.correctId ? '✓ Sharp diagnosis! +20 XP' : '✕ Good catch — queued in Spaced Repetition!'}</strong>
                        <p>${esc(activeQuestion.explanation)}</p>
                      </div>
                      <div class="dq-fb-actions">
                        <button class="dq-btn" data-open-term="${esc(activeQuestion.termId)}">📖 Read Full Mechanism</button>
                        <button class="dq-btn-primary" data-dq-next="1">${qIndex + 1 < quest.questions.length ? 'Continue →' : 'Finish Quest 🎉'}</button>
                      </div>
                    </div>
                  ` : ''}
                ` : '<p class="dq-muted">Loading today’s quest...</p>'}
              </section>

              ${quest.termOfTheDay ? `
                <section class="dq-totd">
                  <div>
                    <span class="dq-q-badge">✨ MECHANISM OF THE DAY · ${esc(activeTrackMeta.label)} · ${esc(dateKey)}</span>
                    <h4>${esc(quest.termOfTheDay.name)}</h4>
                    <p>${esc(quest.termOfTheDay.glossary)}</p>
                  </div>
                  <button class="dq-btn-primary" data-open-term="${esc(quest.termOfTheDay.id)}">Study in 60s →</button>
                </section>
              ` : ''}
            ` : ''}

            <!-- TAB 2: SPACED-REPETITION FLASHCARDS -->
            ${subTab === 'srs' ? `
              <section class="dq-card dq-srs-card">
                <div class="dq-card-head">
                  <div>
                    <h3>Spaced-Repetition Recall Queue (${reviewQueue.length} Cards Due · ${esc(activeTrackMeta.label)})</h3>
                    <p class="dq-muted">Terms you missed in Daily Quest or bookmarked as Learning resurface automatically on an SM-2 schedule (1d → 3d → 7d → 14d), prioritized for your active role track.</p>
                  </div>
                  <span class="dq-mono dq-muted">Completed reviews: <strong>${progress.srsReviews || 0}</strong></span>
                </div>

                ${activeSrs ? `
                  <div class="dq-flashcard ${srsFlipped ? 'flipped' : ''}">
                    <div class="dq-fc-top">
                      <span class="dq-q-badge">${esc(activeSrs.reason)}</span>
                      <span class="dq-mono dq-muted">${esc(activeSrs.term.layer)} · Card ${(srsIndex % reviewQueue.length) + 1}/${reviewQueue.length}</span>
                    </div>
                    <h3 class="dq-fc-title">${esc(activeSrs.term.name)}</h3>
                    <p class="dq-fc-ask">Before revealing, explain from first principles: <strong>Where is its trust boundary, how does it fail, and how do engineers harden it?</strong></p>

                    ${srsFlipped ? `
                      <div class="dq-fc-answer">
                        <div class="dq-fc-block"><strong>Glossary:</strong> ${esc(activeSrs.term.glossary)}</div>
                        <div class="dq-fc-block"><strong>Trust Boundary:</strong> ${esc(activeSrs.term.firstPrinciples.trustBoundary)}</div>
                        <div class="dq-fc-block sec"><strong>🛡️ Security Signal:</strong> ${esc(activeSrs.term.forSecurityAnalysts.abuseModes?.[0] || activeSrs.term.forSecurityAnalysts.attackSurface)}</div>
                        <div class="dq-fc-block eng"><strong>🔧 Engineer Fix:</strong> ${esc(activeSrs.term.forEngineers.securePattern)}</div>
                      </div>
                      <div class="dq-srs-actions">
                        <button class="dq-rate again" data-srs-rate="again" data-srs-term="${esc(activeSrs.term.id)}">Again (1d · +5 XP)</button>
                        <button class="dq-rate good" data-srs-rate="good" data-srs-term="${esc(activeSrs.term.id)}">Good (+3d · +15 XP)</button>
                        <button class="dq-rate easy" data-srs-rate="easy" data-srs-term="${esc(activeSrs.term.id)}">Easy — Mark Mastered (+15 XP)</button>
                        <button class="dq-btn" data-open-term="${esc(activeSrs.term.id)}">📖 Open Card</button>
                      </div>
                    ` : `
                      <button class="dq-btn-primary dq-reveal-btn" data-srs-flip="1">Reveal First-Principles Answer</button>
                    `}
                  </div>
                ` : '<p class="dq-muted">All caught up! Complete a Daily Quest or explore the Dictionary to queue more cards.</p>'}
              </section>
            ` : ''}

            <!-- TAB 3: READINESS RINGS, BADGES & TEAM SAAS DIGEST -->
            ${subTab === 'team' ? `
              <section class="dq-card">
                <div class="dq-card-head">
                  <div>
                    <h3>7-Layer Mastery Rings &amp; Readiness Score</h3>
                    <p class="dq-muted">Track balanced Security ↔ Engineering mastery across all 7 computing layers (${ds.terms.length} mechanisms).</p>
                  </div>
                  <div class="dq-readiness-pill">Readiness: <strong>${readiness.readinessScore} / 100</strong></div>
                </div>
                <div class="dq-rings-grid">
                  ${readiness.layers.map(l => `
                    <div class="dq-ring-card">
                      ${renderMasteryRing(l.pct, l.color)}
                      <div class="dq-ring-meta">
                        <strong>L0${l.order} ${esc(l.shortName)}</strong>
                        <span>${l.mastered}/${l.total} mastered</span>
                      </div>
                    </div>
                  `).join('')}
                </div>
              </section>

              <section class="dq-card">
                <h3>Achievement Badges (${readiness.badges.filter(b => b.unlocked).length} / ${readiness.badges.length} Unlocked)</h3>
                <div class="dq-badges-grid">
                  ${readiness.badges.map(b => `
                    <div class="dq-badge-card ${b.unlocked ? 'unlocked' : 'locked'}">
                      <span class="dq-badge-ico">${b.icon}</span>
                      <div>
                        <strong>${esc(b.name)}</strong>
                        <p>${esc(b.desc)}</p>
                      </div>
                    </div>
                  `).join('')}
                </div>
              </section>

              <section class="dq-card">
                <div class="dq-card-head">
                  <div>
                    <h3>Weekly Team SaaS Briefing (Slack / Teams / Email Digest)</h3>
                    <p class="dq-muted">Auto-compiled from live Google Trends breakouts, Mechanism of the Day, and today’s 60-second team poll—ready to post in <code>#engineering</code> or <code>#secops</code> every Monday.</p>
                  </div>
                  <button class="dq-btn-primary" data-copy-digest="1">📋 Copy Slack / Email Digest</button>
                </div>
                <pre class="dq-digest-box"><code>${esc(digestMd)}</code></pre>

                <div class="dq-sync-bar">
                  <div>
                    <strong>Portable Progress Backup (Zero Lock-In):</strong>
                    <span class="dq-muted">Export or restore your Streak, XP, Completed Dates, Badges &amp; Spaced-Repetition JSON across devices (Local Hub syncs automatically to SQLite).</span>
                  </div>
                  <div class="dq-sync-btns" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                    <button class="dq-btn" data-export-progress="1">⬇ Copy Sync Code</button>
                    <input class="dq-import-input" data-import-input placeholder="Paste Sync JSON..." aria-label="Paste Sync Code JSON" style="height:32px;padding:0 10px;border-radius:8px;border:1px solid var(--surface-border);background:var(--bg-solid);color:var(--text);font-size:12px;width:190px;" />
                    <button class="dq-btn" data-import-progress="1">⬆ Restore</button>
                  </div>
                </div>
              </section>
            ` : ''}
          </div>
        `;

        // Wire role track selector
        container.querySelectorAll('[data-role-track]').forEach(btn => {
          btn.addEventListener('click', () => {
            const nextTrack = normalizeRoleTrack(btn.dataset.roleTrack);
            if (nextTrack === normalizeRoleTrack(progress.roleTrack)) return;
            const updated = { ...progress, roleTrack: nextTrack };
            persistProgress(updated);
            qIndex = 0;
            hearts = 3;
            combo = 0;
            answeredOption = null;
            sessionResults = [];
            missedTermIds = [];
            justCompleted = false;
            bonusSeedIndex = 0;
            srsFlipped = false;
            srsIndex = 0;
            const label = ROLE_TRACKS.find(t => t.id === nextTrack)?.label || nextTrack;
            copiedToast = `🎯 Switched Daily Quest & SRS focus to ${label}.`;
            render();
          });
        });

        // Wire subtab event listeners
        container.querySelectorAll('[data-dq-tab]').forEach(btn => {
          btn.addEventListener('click', () => {
            subTab = btn.dataset.dqTab;
            copiedToast = '';
            render();
          });
        });

        container.querySelectorAll('[data-dq-answer]').forEach(btn => {
          btn.addEventListener('click', () => {
            if (!activeQuestion || answeredOption) return;
            answeredOption = btn.dataset.dqAnswer;
            const ok = answeredOption === activeQuestion.correctId;
            if (ok) {
              combo += 1;
            } else {
              combo = 0;
              hearts = Math.max(0, hearts - 1);
              missedTermIds.push(activeQuestion.termId);
            }
            sessionResults.push(ok);
            render();
          });
        });

        container.querySelector('[data-dq-next]')?.addEventListener('click', () => {
          if (qIndex + 1 < quest.questions.length) {
            qIndex += 1;
            answeredOption = null;
          } else {
            // Complete Daily Quest!
            justCompleted = true;
            if (bonusSeedIndex === 0 && !rawTodayRecord) {
              const updated = recordDailyQuestCompletion(progress, {
                dateKey,
                results: sessionResults,
                missedTermIds,
                roleTrack: activeTrack,
              });
              persistProgress(updated);
            } else {
              // Bonus round or secondary role track practice awards +15 XP per correct answer
              const bonusXp = sessionResults.filter(Boolean).length * 15;
              const updated = {
                ...progress,
                xp: (progress.xp || 0) + bonusXp,
                todayDate: dateKey,
                todayXp: (progress.todayDate === dateKey ? (progress.todayXp || 0) : 0) + bonusXp,
              };
              persistProgress(updated);
            }
            qIndex += 1;
            answeredOption = null;
          }
          render();
        });

        container.querySelector('[data-bonus-round]')?.addEventListener('click', () => {
          bonusSeedIndex += 1;
          qIndex = 0;
          hearts = 3;
          combo = 0;
          answeredOption = null;
          sessionResults = [];
          missedTermIds = [];
          justCompleted = false;
          render();
        });

        container.querySelector('[data-copy-share]')?.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(shareText);
          } catch {
            // clipboard unavailable in headless contexts
          }
          copiedToast = '✓ Shareable Daily Score Card copied to clipboard!';
          render();
        });

        container.querySelector('[data-copy-digest]')?.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(digestMd);
          } catch {
            // ignore
          }
          copiedToast = '✓ Weekly Team Slack/Email Digest copied to clipboard!';
          render();
        });

        container.querySelector('[data-export-progress]')?.addEventListener('click', async () => {
          const unlockedBadgeIds = readiness.badges.filter(b => b.unlocked).map(b => b.id);
          const exportPayload = {
            ...progress,
            badges: [...new Set([...(progress.badges || []), ...unlockedBadgeIds])],
          };
          try {
            await navigator.clipboard.writeText(JSON.stringify(exportPayload));
          } catch {
            // ignore
          }
          copiedToast = '✓ Portable Streak, Completed Dates, Badges, XP & SRS JSON copied to clipboard!';
          render();
        });

        container.querySelector('[data-import-progress]')?.addEventListener('click', () => {
          const raw = container.querySelector('[data-import-input]')?.value?.trim() || '';
          if (!raw) {
            copiedToast = 'Paste a previously copied Sync JSON first.';
            render();
            return;
          }
          try {
            const parsed = JSON.parse(raw);
            const restored = sanitizeRestoredProgress(parsed);
            persistProgress(restored);
            copiedToast = `✓ Restored ${restored.streak}-day streak, ${restored.completedDates.length} completed day(s), ${restored.badges.length} badge(s), ${Object.keys(restored.srs).length} SRS card(s) & ${restored.xp} XP!`;
          } catch (err) {
            copiedToast = `✗ Invalid Sync JSON: ${err.message}`;
          }
          render();
        });

        container.querySelector('[data-srs-flip]')?.addEventListener('click', () => {
          srsFlipped = true;
          render();
        });

        container.querySelectorAll('[data-srs-rate]').forEach(btn => {
          btn.addEventListener('click', () => {
            const rating = btn.dataset.srsRate;
            const termId = btn.dataset.srsTerm;
            const updated = recordSrsReview(progress, { termId, rating, dateKey });
            persistProgress(updated);
            if (rating === 'easy') {
              ctx.host?.call?.('setBookmark', { termId, mastery: 'mastered' });
            }
            srsFlipped = false;
            srsIndex += 1;
            copiedToast = rating === 'again' ? 'Queued for tomorrow (+5 XP)' : '✓ Review recorded (+15 XP)';
            render();
          });
        });

        container.querySelectorAll('[data-open-term]').forEach(btn => {
          btn.addEventListener('click', () => {
            ctx.navigate('dictionary', { termId: btn.dataset.openTerm });
          });
        });
      }

      render();
      startCountdown();

      return {
        update(nextContext) {
          currentCtx = nextContext;
          if (nextContext?.progress && nextContext.progress.updatedAt !== progress.updatedAt) {
            progress = { ...createDefaultProgress(), ...nextContext.progress };
            progress.roleTrack = normalizeRoleTrack(progress.roleTrack);
          }
          render();
        },
        dispose() {
          if (countdownTimer) clearInterval(countdownTimer);
          countdownTimer = null;
          container.innerHTML = '';
        },
      };
    },
  };
}
