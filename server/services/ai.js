const ABUSIVE_PATTERNS = [
  /\b(fuck|fucking|fucked|fucker|shit|bullshit|bitch|asshole|bastard|dick|cunt|whore|slut|retard|faggot|nigger|chutiya|madarchod|behenchod|bhosdike|randi|harami|kutta|kamina)\b/i,
  /\b(kill\s+yourself|kys|go\s+die|die\s+in\s+a\s+fire|i\s+will\s+kill\s+you)\b/i,
];

function createAiService(config) {
  function hasLlmKey() {
    return Boolean(config.geminiApiKey || config.groqApiKey || config.openrouterApiKey);
  }

  async function callLlm(systemPrompt, userPrompt, { maxTokens = 180, timeoutMs = 4500 } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      if (config.geminiApiKey) {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(
          config.geminiApiKey
        )}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
            generationConfig: { temperature: 0.2, maxOutputTokens: maxTokens },
          }),
        });
        if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        return text ? text.trim() : null;
      }

      if (config.groqApiKey || config.openrouterApiKey) {
        const isGroq = Boolean(config.groqApiKey);
        const url = isGroq
          ? 'https://api.groq.com/openai/v1/chat/completions'
          : 'https://openrouter.ai/api/v1/chat/completions';
        const apiKey = isGroq ? config.groqApiKey : config.openrouterApiKey;
        const model = isGroq ? 'llama-3.1-8b-instant' : 'google/gemini-2.0-flash-001';

        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          signal: controller.signal,
          body: JSON.stringify({
            model,
            temperature: 0.2,
            max_tokens: maxTokens,
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userPrompt },
            ],
          }),
        });
        if (!res.ok) throw new Error(`LLM HTTP ${res.status}`);
        const data = await res.json();
        const text = data?.choices?.[0]?.message?.content;
        return text ? text.trim() : null;
      }

      return null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  function generateDeterministicCommentary(ball) {
    const overStr = `${ball.over_num - 1}.${ball.ball_num}`;
    if (ball.is_wicket) {
      const victim = ball.dismissed_player || ball.batsman;
      return `${overStr}: WICKET! ${victim} is ${ball.wicket_type || 'out'} off ${ball.bowler}!`;
    }
    if (ball.extra_type === 'wd') {
      return `${overStr}: Wide delivery from ${ball.bowler}, ${ball.total_runs} extra run${
        ball.total_runs > 1 ? 's' : ''
      } added.`;
    }
    if (ball.extra_type === 'nb') {
      return `${overStr}: No-ball by ${ball.bowler}! ${ball.batsman} collects ${ball.runs_off_bat} off the bat (${ball.total_runs} total).`;
    }
    if (ball.extra_type === 'b' || ball.extra_type === 'lb') {
      const label = ball.extra_type === 'b' ? 'bye' : 'leg-bye';
      return `${overStr}: ${ball.bowler} to ${ball.batsman}, ${ball.total_runs} ${label}${
        ball.total_runs > 1 ? 's' : ''
      } taken.`;
    }
    if (ball.runs_off_bat === 6) {
      return `${overStr}: SIX! ${ball.batsman} launches ${ball.bowler} cleanly over the ropes!`;
    }
    if (ball.runs_off_bat === 4) {
      return `${overStr}: FOUR! ${ball.batsman} threads the gap off ${ball.bowler} for a boundary.`;
    }
    if (ball.runs_off_bat === 0) {
      return `${overStr}: Dot ball! Tight delivery from ${ball.bowler} to ${ball.batsman}.`;
    }
    return `${overStr}: ${ball.bowler} to ${ball.batsman}, ${ball.runs_off_bat} run${
      ball.runs_off_bat > 1 ? 's' : ''
    } taken.`;
  }

  async function generateLlmCommentary(ball) {
    if (!hasLlmKey()) return null;
    const systemPrompt =
      'You are a live cricket commentator. Write ONE concise, exciting commentary sentence (max 22 words) describing ONLY the provided ball data. Do NOT invent any match score, overs total, player career stats, or weather.';
    const userPrompt = JSON.stringify({
      over: `${ball.over_num - 1}.${ball.ball_num}`,
      batsman: ball.batsman,
      bowler: ball.bowler,
      runsOffBat: ball.runs_off_bat,
      extras: ball.extras,
      extraType: ball.extra_type,
      totalRuns: ball.total_runs,
      isWicket: Boolean(ball.is_wicket),
      wicketType: ball.wicket_type,
      dismissedPlayer: ball.dismissed_player,
    });
    return callLlm(systemPrompt, userPrompt, { maxTokens: 70, timeoutMs: 3500 });
  }

  async function moderateChatMessage(text) {
    const trimmed = String(text || '').trim();
    if (!trimmed) {
      return { allowed: false, reason: 'Message cannot be empty.' };
    }
    if (trimmed.length > 400) {
      return { allowed: false, reason: 'Message exceeds 400 characters.' };
    }

    // Fast deterministic abuse/profanity/threat guard
    const normalized = trimmed.replace(/[0@1!3$]/g, (ch) => {
      const map = { '0': 'o', '@': 'a', '1': 'i', '!': 'i', '3': 'e', '$': 's' };
      return map[ch] || ch;
    });
    for (const pattern of ABUSIVE_PATTERNS) {
      if (pattern.test(trimmed) || pattern.test(normalized)) {
        return {
          allowed: false,
          reason: 'Message blocked by moderation: abusive or hateful language is not allowed.',
        };
      }
    }

    if (hasLlmKey()) {
      const verdict = await callLlm(
        'You are a chat moderator for a sports fan chat. Reply ONLY with "ALLOW" or "BLOCK: <short reason>". Block hate speech, slurs, harassment, threats, explicit sexual content, and severe profanity. Allow normal sports banter like "what a six!" or "terrible shot".',
        trimmed,
        { maxTokens: 30, timeoutMs: 2500 }
      );
      if (verdict && verdict.toUpperCase().startsWith('BLOCK')) {
        return {
          allowed: false,
          reason: verdict.replace(/^BLOCK:?\s*/i, '') || 'Message blocked by AI moderation.',
        };
      }
    }

    return { allowed: true };
  }

  function buildGroundedFacts(scorecard, balls) {
    const active = scorecard.active;
    const allBatsmen = [
      ...scorecard.innings[1].batsmen.map((b) => ({ ...b, innings: 1 })),
      ...scorecard.innings[2].batsmen.map((b) => ({ ...b, innings: 2 })),
    ];
    const allBowlers = [
      ...scorecard.innings[1].bowlers.map((b) => ({ ...b, innings: 1 })),
      ...scorecard.innings[2].bowlers.map((b) => ({ ...b, innings: 2 })),
    ];

    const topScorer = [...allBatsmen].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0] || null;
    const topBowler =
      [...allBowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0] || null;

    return {
      match: {
        title: scorecard.title,
        format: scorecard.format,
        venue: scorecard.venue,
        status: scorecard.status,
        currentInnings: scorecard.currentInnings,
        oversLimit: scorecard.oversLimit,
        target: scorecard.target,
        totalBallsRecorded: balls.length,
      },
      innings1: {
        team: scorecard.innings[1].team,
        runs: scorecard.innings[1].runs,
        wickets: scorecard.innings[1].wickets,
        overs: scorecard.innings[1].overs,
        runRate: scorecard.innings[1].runRate,
        batsmen: scorecard.innings[1].batsmen,
        bowlers: scorecard.innings[1].bowlers,
        fallOfWickets: scorecard.innings[1].fallOfWickets,
      },
      innings2: {
        team: scorecard.innings[2].team,
        runs: scorecard.innings[2].runs,
        wickets: scorecard.innings[2].wickets,
        overs: scorecard.innings[2].overs,
        runRate: scorecard.innings[2].runRate,
        batsmen: scorecard.innings[2].batsmen,
        bowlers: scorecard.innings[2].bowlers,
        fallOfWickets: scorecard.innings[2].fallOfWickets,
      },
      activeInnings: {
        team: active.team,
        runs: active.runs,
        wickets: active.wickets,
        overs: active.overs,
        runRate: active.runRate,
        currentStriker: active.currentStriker,
        currentNonStriker: active.currentNonStriker,
        currentBowler: active.currentBowler,
      },
      chase: scorecard.chase,
      leaders: {
        topScorer,
        topBowler,
      },
    };
  }

  function answerFromFactsDeterministically(facts, question) {
    const q = String(question || '').toLowerCase().trim();
    if (!q) {
      return 'Please ask a question about the current match.';
    }

    if (facts.match.totalBallsRecorded === 0) {
      return 'No balls have been bowled in this match yet, so there are no live stats to report.';
    }

    // Refuse out-of-scope questions explicitly
    const outOfScopeKeywords = [
      'weather',
      'rain',
      'temperature',
      'pitch',
      'salary',
      'net worth',
      'wife',
      'age',
      'birthday',
      'born',
      'height',
      'auction',
      'career',
      'world cup',
      'ipl',
      'tomorrow',
      'next match',
      'who will win',
      'predict',
      'umpire',
      'referee',
      'toss',
      'coach',
      'bitcoin',
      'capital of',
    ];
    if (outOfScopeKeywords.some((kw) => q.includes(kw))) {
      return 'I cannot answer that from the available match data. I only have live ball-by-ball match statistics.';
    }

    // Top scorer / most runs
    if (q.includes('top scorer') || q.includes('most runs') || q.includes('highest scorer')) {
      const top = facts.leaders.topScorer;
      if (!top) return 'I cannot answer that from the available match data.';
      return `${top.name} is the top scorer so far with ${top.runs} run${
        top.runs === 1 ? '' : 's'
      } off ${top.balls} ball${top.balls === 1 ? '' : 's'} (${top.fours} fours, ${top.sixes} sixes).`;
    }

    // Top bowler / most wickets
    if (
      q.includes('most wickets') ||
      q.includes('top bowler') ||
      q.includes('best bowler') ||
      q.includes('leading wicket')
    ) {
      const top = facts.leaders.topBowler;
      if (!top) return 'I cannot answer that from the available match data.';
      return `${top.name} leads the bowling with ${top.wickets} wicket${
        top.wickets === 1 ? '' : 's'
      } for ${top.runs} runs in ${top.overs} overs (economy ${top.economy}).`;
    }

    // Current score / scoreboard
    if (q.includes('score') || q.includes('runs') || q.includes('wickets') || q.includes('overs')) {
      const a = facts.activeInnings;
      let ans = `${a.team} is ${a.runs}/${a.wickets} in ${a.overs} overs (run rate ${a.runRate}).`;
      if (facts.chase) {
        ans += ` Target is ${facts.chase.target}; ${facts.chase.remainingRuns} needed from ${facts.chase.remainingBalls} balls (RRR ${facts.chase.requiredRunRate}).`;
      }
      return ans;
    }

    // Run rate / target
    if (q.includes('run rate') || q.includes('crr') || q.includes('rrr') || q.includes('target')) {
      const a = facts.activeInnings;
      if (facts.chase) {
        return `Current run rate is ${a.runRate}. Target is ${facts.chase.target}, needing ${facts.chase.remainingRuns} runs in ${facts.chase.remainingBalls} balls (required rate ${facts.chase.requiredRunRate}).`;
      }
      return `${a.team}'s current run rate is ${a.runRate} (${a.runs}/${a.wickets} in ${a.overs} overs).`;
    }

    // Who is batting / bowling
    if (q.includes('batting') || q.includes('batsman') || q.includes('crease') || q.includes('striker')) {
      const a = facts.activeInnings;
      if (!a.currentStriker) return 'I cannot determine who is currently at the crease from the match data.';
      return `${a.currentStriker} (striker) and ${a.currentNonStriker} are currently at the crease, facing ${a.currentBowler}.`;
    }

    if (q.includes('bowling') || q.includes('bowler')) {
      const a = facts.activeInnings;
      if (!a.currentBowler) return 'I cannot determine the current bowler from the match data.';
      return `${a.currentBowler} is the current bowler.`;
    }

    // Specific player lookup
    const allBatsmen = [...facts.innings1.batsmen, ...facts.innings2.batsmen];
    for (const b of allBatsmen) {
      if (q.includes(b.name.toLowerCase()) || q.includes(b.name.split(' ').pop().toLowerCase())) {
        return `${b.name} has scored ${b.runs} runs off ${b.balls} balls (${b.fours} fours, ${b.sixes} sixes, ${b.dismissal}).`;
      }
    }

    const allBowlers = [...facts.innings1.bowlers, ...facts.innings2.bowlers];
    for (const bw of allBowlers) {
      if (q.includes(bw.name.toLowerCase()) || q.includes(bw.name.split(' ').pop().toLowerCase())) {
        return `${bw.name} has bowled ${bw.overs} overs, conceding ${bw.runs} runs and taking ${bw.wickets} wickets (economy ${bw.economy}).`;
      }
    }

    return 'I cannot answer that from the available match data. Try asking about the current score, top scorer, leading bowler, run rate, or a player in this match.';
  }

  async function askMatch({ scorecard, balls, question }) {
    const facts = buildGroundedFacts(scorecard, balls);

    if (hasLlmKey() && balls.length > 0) {
      const systemPrompt = [
        'You are Krikbuzz AI, a strictly grounded cricket match analyst.',
        'Answer the user question using ONLY the JSON match facts provided.',
        'NEVER invent, guess, or extrapolate any statistic, player, or number not explicitly present in the JSON.',
        'If the JSON does not contain enough information to answer, reply exactly: "I cannot answer that from the available match data."',
        'Keep the answer concise (1-3 sentences).',
      ].join(' ');

      const llmAnswer = await callLlm(
        systemPrompt,
        `FACTS:\n${JSON.stringify(facts)}\n\nQUESTION:\n${question}`,
        { maxTokens: 160, timeoutMs: 4500 }
      );
      if (llmAnswer) {
        return llmAnswer;
      }
    }

    return answerFromFactsDeterministically(facts, question);
  }

  async function generateInningsSummary(inningsStats, match) {
    const topBat = [...inningsStats.batsmen].sort((a, b) => b.runs - a.runs)[0];
    const topBowl = [...inningsStats.bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];

    const fallback = {
      team: inningsStats.team,
      score: `${inningsStats.runs}/${inningsStats.wickets}`,
      overs: inningsStats.overs,
      highlights: [
        `${inningsStats.team} posted ${inningsStats.runs}/${inningsStats.wickets} in ${inningsStats.overs} overs at ${inningsStats.runRate} RPO.`,
        topBat
          ? `${topBat.name} led the batting with ${topBat.runs} (${topBat.balls}b, ${topBat.fours}x4, ${topBat.sixes}x6).`
          : `Extras contributed ${inningsStats.extras.total} runs to the total.`,
        topBowl
          ? `${topBowl.name} was the pick of the bowlers with ${topBowl.wickets}/${topBowl.runs} in ${topBowl.overs} overs.`
          : `Bowling unit conceded ${inningsStats.extras.total} extras.`,
      ],
    };

    if (!hasLlmKey()) return fallback;

    const llmText = await callLlm(
      'Summarize this cricket innings in exactly 3 bullet highlights (each under 18 words) using ONLY the provided JSON stats. Return plain text with 3 lines starting with "- ".',
      JSON.stringify({
        match: match.title,
        team: inningsStats.team,
        runs: inningsStats.runs,
        wickets: inningsStats.wickets,
        overs: inningsStats.overs,
        runRate: inningsStats.runRate,
        topBatsman: topBat || null,
        topBowler: topBowl || null,
      }),
      { maxTokens: 160, timeoutMs: 4000 }
    );

    if (llmText) {
      const lines = llmText
        .split('\n')
        .map((l) => l.replace(/^[-*•\d.]+\s*/, '').trim())
        .filter(Boolean)
        .slice(0, 3);
      if (lines.length === 3) {
        return { ...fallback, highlights: lines };
      }
    }

    return fallback;
  }

  return {
    hasLlmKey,
    generateDeterministicCommentary,
    generateLlmCommentary,
    moderateChatMessage,
    askMatch,
    generateInningsSummary,
  };
}

module.exports = { createAiService };
