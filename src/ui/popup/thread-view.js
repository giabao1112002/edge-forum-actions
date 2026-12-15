// Rendering only; state and correction persistence belong to the app controller.
function createThreadView({ document, state, domain, saveAndRender, setPmStatus, setEscalated, setReplyHandled }) {
  const { planAction, scopeThread, inferProcessStage, inferPostAction, caseTitle } = domain;
  const postLink = (id) => `${state.thread.url}#${encodeURIComponent(id.startsWith('question-') ? `${id}-expander` : id)}`;
  function select(choices, selected, onChange) {
    const input = document.createElement('select');
    for (const [value, text] of choices) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = text;
      input.append(option);
    }
    input.value = selected;
    input.addEventListener('change', () => onChange(input.value));
    return input;
  }
  function renderResult() {
    const result = planAction(state.thread, state.settings);
    const box = document.getElementById('result');
    const escalated = state.thread.site === 'devcommunity' && state.settings.escalated;
    box.className = escalated ? 'escalated' : result.tone;
    box.replaceChildren();
    const heading = document.createElement('h3');
    heading.textContent = result.action;
    const deadline = document.createElement('p');
    deadline.className = 'result-deadline';
    deadline.textContent = result.due ? `Calculated due date: ${result.due} (${result.tone})`
      : result.handledReplyId ? 'No response due for this reviewed reply'
      : result.tone === 'completed' ? 'No strike deadline' : 'Date not calculated';
    box.append(heading, deadline);
    if (escalated) {
      const notice = document.createElement('p');
      notice.textContent = 'Escalated — stays yellow until you confirm the escalation is handled. Public status and deadlines do not clear this flag.';
      box.append(notice);
    }
    for (const source of result.evidence?.filter((item) => item.actor) || []) {
      const teammate = document.createElement('p');
      teammate.textContent = `Teammate action: ${source.actor} — ${source.label}.`;
      box.append(teammate);
    }
    if (result.pm) {
      const pm = document.createElement('p');
      pm.textContent = result.pm.sentAt ? `PM confirmed manually: ${new Date(result.pm.sentAt).toLocaleString()}`
        : `PM customer by ${result.pm.due} (1 business day after your first answer). This cannot be verified from the public thread.`;
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = result.pm.sentAt ? 'Undo PM confirmation' : 'I sent the PM';
      button.addEventListener('click', async () => {
        button.disabled = true;
        try { await setPmStatus({ id: state.thread.id, site: state.thread.site || 'learn', pm: result.pm }, !result.pm.sentAt); }
        finally { button.disabled = false; }
      });
      box.append(pm, button);
    }
    for (const [index, strikeDate] of (result.postedStrikes || []).entries()) {
      const posted = document.createElement('p');
      posted.textContent = `Observed strike ${index + 1} posted: ${strikeDate}`;
      box.append(posted);
    }
    if (result.predictedClose) {
      const closeDate = document.createElement('p');
      closeDate.textContent = `Predicted close day: ${result.predictedClose}`;
      const condition = document.createElement('p');
      condition.className = 'hint';
      condition.textContent = 'Forecast only: customer stays silent and steps happen on schedule. CI closure is not verified.';
      box.append(closeDate, condition);
    }
    const reason = document.createElement('p');
    reason.className = 'result-reason';
    reason.textContent = result.reason;
    box.append(reason);
    if (state.thread.site === 'learn' && state.cases.some((item) => item.id === state.thread.id && item.site === 'learn') &&
        (result.action === 'Follow up with customer' || result.handledReplyId)) {
      const thread = state.thread;
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = result.handledReplyId ? 'Undo reply review' : 'Reviewed reply — no response needed';
      button.addEventListener('click', async () => {
        button.disabled = true;
        try { await setReplyHandled(thread, !result.handledReplyId); }
        catch (error) { document.getElementById('message').textContent = error.message; }
        finally { button.disabled = false; }
      });
      box.append(button);
    }
    if (result.evidence?.length) {
      const explanation = document.createElement('details');
      explanation.className = 'disclosure';
      const title = document.createElement('summary');
      title.textContent = 'Why this date?';
      const list = document.createElement('ol');
      list.className = 'evidence';
      for (const item of result.evidence) {
        const row = document.createElement('li');
        const link = document.createElement('a');
        link.href = postLink(item.entryId);
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = `${item.label}${item.actor ? ` by ${item.actor}` : ''}: ${new Date(item.timestamp).toLocaleDateString()}`;
        row.append(link);
        list.append(row);
      }
      if (result.rule) {
        const row = document.createElement('li');
        row.textContent = `Rule: ${result.rule}; calculated due ${result.due}`;
        list.append(row);
      }
      if (result.action.startsWith('Post ') && result.action.includes('strike')) {
        const row = document.createElement('li');
        row.textContent = 'No customer reply in your conversation since this response.';
        list.append(row);
      }
      explanation.append(title, list);
      box.append(explanation);
    }
  }
  function renderThread() {
    const { profileLoading, thread, settings, supportAuthorId, cases } = state;
    if (profileLoading || !thread || !settings) return;
    const renderedThread = thread;
    const renderedSettings = settings;
    document.getElementById('thread').hidden = false;
    document.getElementById('title').textContent = caseTitle(thread);
    document.getElementById('thread-url').value = thread.url;
    const saveButton = document.getElementById('save-case');
    const site = normalizeSupportSite(thread.site || state.supportSite || 'learn');
    const alreadySaved = cases.some((item) => item.id === thread.id && item.site === site);
    saveButton.textContent = alreadySaved ? 'Saved in My Cases' : 'Save to My Cases';
    saveButton.disabled = !supportAuthorId || alreadySaved;
    const escalationButton = document.getElementById('escalation-toggle');
    escalationButton.hidden = site !== 'devcommunity' || !alreadySaved;
    escalationButton.disabled = state.profileLoading;
    escalationButton.textContent = settings.escalated ? 'Confirm escalation handled' : 'Mark as Escalated';
    const scoped = scopeThread(thread, supportAuthorId);
    const question = scoped.entries.find((entry) => entry.type === 'question');
    const stage = inferProcessStage(scoped.entries, question?.authorId, supportAuthorId);
    const acceptedAnswer = scoped.entries.find((entry) => entry.id === thread.acceptedAnswerId);
    const result = planAction(thread, settings);
    document.getElementById('stage').textContent = !supportAuthorId ? 'Set your support profile to calculate an action'
      : thread.acceptedAnswerId ? acceptedAnswer?.authorId === supportAuthorId
        ? 'Stage: Your answer accepted by question author' : 'Stage: Another answer accepted by question author'
      : result.handledReplyId ? 'Stage: Customer reply reviewed manually; CI closure unverified'
      : result.tone === 'completed' ? 'Stage: Final follow-up posted; verify CI closure'
      : {
        'pre-response': 'Stage: Waiting for your first answer',
        first: 'Stage: First answer; no customer reply',
        ongoing: 'Stage: Ongoing investigation; customer replied and you responded',
        'awaiting-customer': 'Stage: Customer replied; your follow-up is next'
      }[stage];
    document.getElementById('excluded').textContent = scoped.excludedCount
      ? `${scoped.excludedCount} post(s) outside your conversation excluded, including replies under other answers.`
      : 'No posts outside your conversation found.';
    const container = document.getElementById('entries');
    container.replaceChildren();
    for (const entry of scoped.entries) {
      const card = document.createElement('div');
      card.className = 'entry';
      const header = document.createElement('a');
      header.href = postLink(entry.id);
      header.target = '_blank';
      header.rel = 'noopener noreferrer';
      header.textContent = `${entry.author} · ${entry.type}`;
      const time = document.createElement('time');
      time.dateTime = entry.timestamp;
      time.textContent = ` ${new Date(entry.timestamp).toLocaleString()}`;
      const excerpt = document.createElement('p');
      excerpt.textContent = entry.excerpt;
      card.append(header, time, excerpt);
      if (entry.type !== 'question' && (entry.authorId === supportAuthorId || entry.teamReply)) {
        const actionLabel = document.createElement('label');
        actionLabel.textContent = entry.teamReply ? 'Teammate action' : 'Your action';
        const choices = [['response', 'Response / follow-up'], ['strike', 'Strike comment'],
          ['last', 'Last quality response'], ['ignore', 'Not part of this process']];
        if (entry.teamReply) choices.unshift(['review', 'Classify teammate action']);
        const actionInput = select(choices,
        settings.actions[entry.id] || inferPostAction(entry, scoped.entries, question?.authorId, supportAuthorId,
          settings.actions, thread.site),
        (value) => {
          if (state.profileLoading || renderedThread !== state.thread || renderedSettings !== state.settings) return;
          renderedSettings.actions[entry.id] = value;
          saveAndRender(renderedThread, renderedSettings).catch((error) => {
            document.getElementById('message').textContent = error.message;
          });
        });
        card.append(actionLabel, actionInput);
      }
      container.append(card);
    }
    renderResult();
  }
  document.getElementById('escalation-toggle').addEventListener('click', async () => {
    if (state.thread?.site !== 'devcommunity' || state.profileLoading) return;
    const button = document.getElementById('escalation-toggle');
    button.disabled = true;
    try { await setEscalated(state.thread, !state.settings.escalated); }
    catch (error) { document.getElementById('message').textContent = error.message; }
    finally { button.disabled = false; }
  });
  return { renderThread };
}
