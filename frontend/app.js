"use strict";

// The backend is a separate service. `config.js` sets the default; ?api=…
// overrides it, which is handy when the API runs on another port.
const QUERY = new URLSearchParams(window.location.search);
const API_BASE = (QUERY.get("api") || window.BRASSWORK_API || "").replace(/\/+$/, "");

const state = {
  selected: null,
  detail: null,
  all: null,
  view: "dashboard",
};

const AREA_LABELS = {
  WOOD: "Woodshop",
  ELEC: "Electronics bench",
  PRINT3D: "3D printers",
  LASER: "Laser cutter",
  TEXT: "Textiles studio",
  METAL: "Metal shop",
};

const DECISION_LABELS = {
  book_induction: "Book induction",
  request_info: "Ask for more info",
  decline: "Decline",
};

const DECISION_TONE = {
  book_induction: "good",
  request_info: "warn",
  decline: "bad",
};

function el(tag, attrs, children) {
  const node = document.createElement(tag);
  Object.entries(attrs || {}).forEach(([key, value]) => {
    if (value === null || value === undefined) return;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key === "style") node.setAttribute("style", value);
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value);
  });
  (children || []).forEach((child) => {
    if (child === null || child === undefined) return;
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  });
  return node;
}

async function api(path, options) {
  let response;
  try {
    response = await fetch(API_BASE + path, options);
  } catch (error) {
    throw new Error(`cannot reach the review API at ${API_BASE || "this origin"}`);
  }
  if (!response.ok) {
    let detail = response.statusText;
    try {
      const body = await response.json();
      if (body && body.detail) detail = body.detail;
    } catch (error) {
      /* keep the status text */
    }
    throw new Error(detail);
  }
  return response.json();
}

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function shortDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function initials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

function areaNames(areas) {
  return (areas || []).map((id) => AREA_LABELS[id] || id).join(", ");
}

// ---------------------------------------------------------------- navigation

function setView(view) {
  state.view = view;
  document.querySelectorAll(".tab").forEach((tab) => {
    const active = tab.dataset.view === view;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", active ? "true" : "false");
  });
  document.getElementById("view-dashboard").classList.toggle("hidden", view !== "dashboard");
  document.getElementById("view-queue").classList.toggle("hidden", view !== "queue");
  if (view === "dashboard") {
    loadDashboard().catch(() => {});
  }
}

function openApplication(applicationId) {
  setView("queue");
  selectApplication(applicationId);
}

function filterQueue({ review = "", decision = "" } = {}) {
  document.getElementById("filter-review").value = review;
  document.getElementById("filter-decision").value = decision;
  document.getElementById("search").value = "";
  document.getElementById("filter-area").value = "";
  document.getElementById("filter-rule").value = "";
  setView("queue");
  loadList().catch((error) => {
    document.getElementById("list-count").textContent = error.message;
  });
}

// ----------------------------------------------------------------- dashboard

function kpi(label, value, note, tone, onclick) {
  const node = el(
    "button",
    {
      class: `kpi ${tone || "neutral"}`,
      type: "button",
      onclick,
    },
    [
      el("span", { class: "kpi-label", text: label }),
      el("span", { class: "kpi-value", text: String(value) }),
      el("span", { class: "kpi-note", text: note }),
    ]
  );
  return node;
}

function renderBars(container, rows) {
  container.replaceChildren();
  const max = Math.max(1, ...rows.map((row) => row.value));
  rows.forEach((row) => {
    container.append(
      el("div", { class: "bar-row" }, [
        el("div", { class: "bar-head" }, [
          el("span", { class: "bar-label", text: row.label }),
          el("span", { class: "bar-value", text: String(row.value) }),
        ]),
        el("div", { class: "bar-track" }, [
          el("div", {
            class: `bar-fill ${row.tone || "neutral"}`,
            style: `width:${row.value === 0 ? 0 : Math.max(4, Math.round((row.value / max) * 100))}%`,
          }),
        ]),
      ])
    );
  });
}

function dataTable(headers, rows, emptyText, rowBuilder) {
  if (!rows.length) {
    return el("p", { class: "empty-soft", text: emptyText });
  }
  return el("table", { class: "data-table" }, [
    el("thead", {}, [el("tr", {}, headers.map((header) => el("th", { text: header })))]),
    el("tbody", {}, rows.map(rowBuilder)),
  ]);
}

function personCell(item) {
  return el("div", { class: "person" }, [
    el("span", { class: "avatar", "aria-hidden": "true", text: initials(item.name) }),
    el("div", { class: "person-text" }, [
      el("span", { class: "person-name", text: item.name || "(no name)" }),
      el("span", { class: "person-id", text: item.application_id }),
    ]),
  ]);
}

function clickableRow(applicationId, cells) {
  const row = el("tr", { tabindex: "0", onclick: () => openApplication(applicationId) }, cells);
  row.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openApplication(applicationId);
    }
  });
  return row;
}

async function loadDashboard() {
  const kpis = document.getElementById("kpis");
  let data;
  try {
    data = await api("/api/applications?limit=2000");
  } catch (error) {
    kpis.replaceChildren(
      el("p", { class: "empty", text: `Could not load the dashboard: ${error.message}` })
    );
    return;
  }

  const all = data.applications;
  state.all = all;
  const booked = all.filter((item) => item.decision === "book_induction");
  const info = all.filter((item) => item.decision === "request_info");
  const declined = all.filter((item) => item.decision === "decline");
  const undecided = all.filter((item) => !item.decision);
  const flagged = all.filter((item) => item.needs_review);
  const decided = all.length - undecided.length;

  kpis.replaceChildren(
    kpi("Applications", all.length, "in this intake", "neutral", () => filterQueue({})),
    kpi("Needs review", flagged.length, "flagged by rules or model", "warn", () =>
      filterQueue({ review: "yes" })
    ),
    kpi("Undecided", undecided.length, "waiting on a person", "neutral", () =>
      filterQueue({ decision: "none" })
    ),
    kpi("Approved", booked.length, "booked for induction", "good", () =>
      filterQueue({ decision: "book_induction" })
    ),
    kpi("Info requested", info.length, "waiting on the applicant", "warn", () =>
      filterQueue({ decision: "request_info" })
    ),
    kpi("Declined", declined.length, "not proceeding", "bad", () =>
      filterQueue({ decision: "decline" })
    )
  );

  renderBars(document.getElementById("decision-bars"), [
    { label: "Booked for induction", value: booked.length, tone: "good" },
    { label: "Info requested", value: info.length, tone: "warn" },
    { label: "Declined", value: declined.length, tone: "bad" },
    { label: "Undecided", value: undecided.length, tone: "neutral" },
  ]);
  document.getElementById("decided-note").textContent = `${decided} of ${all.length} decided`;

  const areaCounts = {};
  all.forEach((item) => {
    (item.areas || []).forEach((areaId) => {
      areaCounts[areaId] = (areaCounts[areaId] || 0) + 1;
    });
  });
  renderBars(
    document.getElementById("area-bars"),
    Object.entries(areaCounts)
      .sort((a, b) => b[1] - a[1])
      .map(([areaId, value]) => ({ label: AREA_LABELS[areaId] || areaId, value, tone: "accent" }))
  );

  document.getElementById("approved-count").textContent =
    `${booked.length} candidate${booked.length === 1 ? "" : "s"}`;
  const bookedSorted = booked
    .slice()
    .sort((a, b) => String(b.decided_at || "").localeCompare(String(a.decided_at || "")));
  document.getElementById("approved-table").replaceChildren(
    dataTable(
      ["Candidate", "Areas", "Decided", "By"],
      bookedSorted,
      "Nobody has been approved yet. Open the review queue, pick a candidate and choose “Book induction”.",
      (item) =>
        clickableRow(item.application_id, [
          el("td", {}, [personCell(item)]),
          el("td", { class: "muted", text: areaNames(item.areas) || "—" }),
          el("td", { class: "nowrap", text: shortDate(item.decided_at) || "—" }),
          el("td", { text: item.decided_by || "staff" }),
        ])
    )
  );

  document.getElementById("flagged-count").textContent =
    `${flagged.length} flagged`;
  document.getElementById("flagged-table").replaceChildren(
    dataTable(
      ["Candidate", "Areas", "Tags", "Submitted"],
      flagged,
      "Nothing is waiting on a person.",
      (item) =>
        clickableRow(item.application_id, [
          el("td", {}, [personCell(item)]),
          el("td", { class: "muted", text: areaNames(item.areas) || "—" }),
          el(
            "td",
            {},
            (item.tags || []).length
              ? [
                  el(
                    "div",
                    { class: "tag-row" },
                    item.tags.map((tag) => el("span", { class: "tag", text: tag }))
                  ),
                ]
              : [el("span", { class: "muted", text: "—" })]
          ),
          el("td", { class: "nowrap muted", text: shortDate(item.submitted_at) || "—" }),
        ])
    )
  );
}

// ----------------------------------------------------------------- queue list

async function loadList() {
  const params = new URLSearchParams();
  const search = document.getElementById("search").value.trim();
  const review = document.getElementById("filter-review").value;
  const decision = document.getElementById("filter-decision").value;
  const area = document.getElementById("filter-area").value;
  const rule = document.getElementById("filter-rule").value;
  if (search) params.set("q", search);
  if (review) params.set("review", review);
  if (decision) params.set("decision", decision);
  if (area) params.set("area", area);
  if (rule) params.set("rule", rule);

  const data = await api(`/api/applications?${params.toString()}`);
  const list = document.getElementById("list");
  list.replaceChildren();
  document.getElementById("list-count").textContent =
    `${data.count} application${data.count === 1 ? "" : "s"}`;

  if (!data.applications.length) {
    list.append(el("li", { class: "empty-soft", text: "No applications match these filters." }));
    return;
  }

  data.applications.forEach((item) => {
    const entry = el(
      "li",
      {
        class:
          "list-item" +
          (item.needs_review ? " flagged" : "") +
          (item.application_id === state.selected ? " selected" : ""),
        tabindex: "0",
        onclick: () => selectApplication(item.application_id),
        onkeydown: (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            selectApplication(item.application_id);
          }
        },
      },
      [
        el("div", { class: "list-main" }, [
          el("span", { class: "avatar small", "aria-hidden": "true", text: initials(item.name) }),
          el("div", { class: "list-text" }, [
            el("div", { class: "list-line" }, [
              el("span", { class: "list-name", text: item.name || "(no name)" }),
              el("span", { class: "list-id", text: item.application_id }),
            ]),
            el("div", { class: "list-line secondary" }, [
              el("span", { text: areaNames(item.areas) || "no areas requested" }),
              item.decision
                ? el("span", {
                    class: `pill ${DECISION_TONE[item.decision] || "decided"}`,
                    text: DECISION_LABELS[item.decision] || item.decision,
                  })
                : item.needs_review
                ? el("span", { class: "pill unclear", text: "needs review" })
                : null,
            ]),
          ]),
        ]),
        item.tags && item.tags.length
          ? el(
              "div",
              { class: "tag-row" },
              item.tags.map((tag) => el("span", { class: "tag", text: tag }))
            )
          : null,
      ]
    );
    list.append(entry);
  });
}

async function selectApplication(applicationId) {
  state.selected = applicationId;
  document.querySelectorAll(".list-item").forEach((node) => node.classList.remove("selected"));
  const detail = document.getElementById("detail");
  detail.replaceChildren(el("p", { class: "empty", text: "Loading…" }));
  try {
    state.detail = await api(`/api/applications/${encodeURIComponent(applicationId)}`);
    renderDetail(state.detail);
    await loadList();
  } catch (error) {
    detail.replaceChildren(el("p", { class: "empty", text: `Could not load: ${error.message}` }));
  }
}

// -------------------------------------------------------------------- detail

function renderDetail(data) {
  const application = data.application || {};
  const draft = data.draft || {};
  const applicant = application.applicant || {};
  const availability = application.availability || {};
  const detail = document.getElementById("detail");
  detail.replaceChildren();

  const heading = el("div", { class: "detail-head" }, [
    el("div", { class: "detail-title" }, [
      el("span", { class: "avatar large", "aria-hidden": "true", text: initials(applicant.name) }),
      el("div", {}, [
        el("h2", { text: applicant.name || "(no name)" }),
        el("p", {
          class: "muted",
          text: `${application.application_id} · submitted ${formatDate(application.submitted_at)} · ${application.channel || "unknown channel"}`,
        }),
      ]),
    ]),
    el("div", { class: "contact" }, [
      applicant.email ? el("div", { text: applicant.email }) : null,
      applicant.phone ? el("div", { text: applicant.phone }) : null,
      applicant.date_of_birth
        ? el("div", { class: "muted", text: `Date of birth ${applicant.date_of_birth}` })
        : null,
    ]),
  ]);
  detail.append(heading);

  detail.append(
    el("section", { class: "card" }, [
      el("h3", { text: "Application" }),
      el("dl", { class: "facts" }, [
        el("dt", { text: "Requested areas" }),
        el("dd", {
          text:
            (application.requested_areas || [])
              .map((a) => `${AREA_LABELS[a] || a} (${a})`)
              .join(", ") || "none",
        }),
        el("dt", { text: "Availability" }),
        el("dd", {}, [
          el("div", { text: availability.timezone || "timezone not given" }),
          el("div", {
            class: "muted",
            text:
              (availability.windows || [])
                .map((w) => `${w.day} ${w.from}–${w.to}`)
                .join(", ") || "no windows given",
          }),
          availability.notes
            ? el("div", { class: "quote-inline", text: availability.notes })
            : null,
        ]),
        application.guardian ? el("dt", { text: "Guardian" }) : null,
        application.guardian
          ? el("dd", {
              text: `${application.guardian.name || ""} (${application.guardian.relationship || "relationship not given"}) · ${application.guardian.email || ""} ${application.guardian.phone || ""}`,
            })
          : null,
        el("dt", { text: "Inductions on record" }),
        el("dd", {
          text: (application.inductions || []).length
            ? application.inductions.map((i) => `${i.induction} (${i.completed_on})`).join(", ")
            : "none",
        }),
      ]),
      el("div", { class: "freetext" }, [
        el("div", {}, [
          el("h4", { text: "Experience" }),
          el("blockquote", { text: application.experience || "(empty)" }),
        ]),
        el("div", {}, [
          el("h4", { text: "Project idea" }),
          el("blockquote", { text: application.project_idea || "(empty)" }),
        ]),
      ]),
    ])
  );

  detail.append(renderRules(data.rule_checks || []));

  detail.append(
    el("section", { class: "card draft" }, [
      el("div", { class: "card-head" }, [
        el("h3", { text: "Model draft" }),
        el("span", { class: "badge draft-badge", text: "Draft — not a decision" }),
      ]),
      el("p", {
        class: "muted small",
        text: `Produced by ${draft.drafted_by === "llm" ? `the model${draft.model ? " (" + draft.model + ")" : ""}` : "the offline drafter"}. Nothing here has been decided.`,
      }),
      el("p", { class: "summary", text: draft.summary || "" }),
      draft.tags && draft.tags.length
        ? el(
            "div",
            { class: "tag-row" },
            draft.tags.map((tag) => el("span", { class: "tag", text: tag }))
          )
        : el("p", { class: "muted", text: "No tags drafted." }),
      draft.suggested_areas && draft.suggested_areas.length
        ? el("div", { class: "block" }, [
            el("h4", { text: "Suggested areas" }),
            el(
              "ul",
              { class: "plain" },
              draft.suggested_areas.map((item) =>
                el("li", {}, [el("strong", { text: item.area_id }), ` — ${item.reason}`])
              )
            ),
          ])
        : null,
      draft.evidence && draft.evidence.length
        ? el("div", { class: "block" }, [
            el("h4", { text: "Quoted from the applicant" }),
            el(
              "ul",
              { class: "plain" },
              draft.evidence.map((item) =>
                el("li", {}, [
                  el("span", { class: "field", text: item.field }),
                  el("blockquote", { class: "quote-inline", text: item.quote }),
                ])
              )
            ),
          ])
        : null,
      draft.questions_for_staff && draft.questions_for_staff.length
        ? el("div", { class: "block" }, [
            el("h4", { text: "Questions for staff" }),
            el(
              "ul",
              { class: "plain" },
              draft.questions_for_staff.map((question) => el("li", { text: question }))
            ),
          ])
        : null,
      draft.needs_review
        ? el("div", { class: "block review" }, [
            el("h4", { text: "Why this needs a person" }),
            el(
              "ul",
              { class: "plain" },
              (draft.review_reasons || []).map((reason) => el("li", { text: reason }))
            ),
          ])
        : null,
    ])
  );

  detail.append(renderDecision(data));
}

function renderRules(rows) {
  if (!rows.length) {
    return el("section", { class: "card" }, [
      el("h3", { text: "Rule checks" }),
      el("p", { class: "muted", text: "No rule checks for this application." }),
    ]);
  }
  const grouped = {};
  rows.forEach((row) => {
    grouped[row.area_id] = grouped[row.area_id] || [];
    grouped[row.area_id].push(row);
  });
  const sections = Object.keys(grouped)
    .sort()
    .map((areaId) =>
      el("div", { class: "rule-group" }, [
        el("h4", { text: `${AREA_LABELS[areaId] || areaId} (${areaId})` }),
        el(
          "table",
          { class: "rules" },
          [
            el(
              "tbody",
              {},
              grouped[areaId].map((row) =>
                el("tr", { class: `result-${row.result}` }, [
                  el("td", { class: "check", text: row.check }),
                  el("td", {}, [el("span", { class: `pill ${row.result}`, text: row.result })]),
                  el("td", { class: "detail", text: row.detail }),
                ])
              )
            ),
          ]
        ),
      ])
    );
  return el("section", { class: "card" }, [
    el("h3", { text: "Rule checks (from code, not the model)" }),
  ].concat(sections));
}

function renderDecision(data) {
  const current = data.decision;
  const form = el("form", {
    class: "decision-form",
    onsubmit: (event) => saveDecision(event),
  });

  const options = el(
    "div",
    { class: "decision-options" },
    Object.entries(DECISION_LABELS).map(([value, label]) =>
      el("label", { class: "radio" }, [
        el("input", {
          type: "radio",
          name: "decision",
          value: value,
          checked: current && current.decision === value ? "checked" : null,
        }),
        el("span", { text: label }),
      ])
    )
  );

  const textarea = el("textarea", {
    id: "decision-reason",
    rows: "3",
    placeholder: "Reason (required to decline; useful for any decision)",
  });
  if (current && current.reason) textarea.value = current.reason;

  const by = el("input", {
    id: "decided-by",
    type: "text",
    placeholder: "Your name",
    value: current ? current.decided_by : "",
  });

  form.append(
    el("h3", { text: "Staff decision" }),
    el("p", {
      class: "muted small",
      text: "This is the decision. It is stored separately from the draft and every change is kept in the history.",
    }),
    current
      ? el("p", { class: "current-decision" }, [
          el("strong", { text: DECISION_LABELS[current.decision] || current.decision }),
          ` · ${formatDate(current.decided_at)}${current.decided_by ? " · " + current.decided_by : ""}`,
        ])
      : el("p", { class: "muted", text: "No decision recorded yet." }),
    options,
    textarea,
    el("div", { class: "form-row" }, [
      by,
      el("button", { type: "submit", class: "button primary", text: "Save decision" }),
    ]),
    el("p", { id: "decision-error", class: "error", role: "alert" })
  );

  const history = el("div", { class: "history" }, [
    el("h4", { text: "Decision history" }),
    data.history && data.history.length
      ? el(
          "ol",
          { class: "plain" },
          data.history.map((entry) =>
            el("li", {}, [
              el("strong", { text: DECISION_LABELS[entry.decision] || entry.decision }),
              ` · ${formatDate(entry.changed_at)}${entry.changed_by ? " · " + entry.changed_by : ""}`,
              entry.reason ? el("div", { class: "muted", text: entry.reason }) : null,
            ])
          )
        )
      : el("p", { class: "muted", text: "No changes yet." }),
  ]);

  return el("section", { class: "card decision" }, [form, history]);
}

async function saveDecision(event) {
  event.preventDefault();
  const form = event.target;
  const errorNode = document.getElementById("decision-error");
  errorNode.textContent = "";
  const selected = form.querySelector('input[name="decision"]:checked');
  if (!selected) {
    errorNode.textContent = "Choose a decision first.";
    return;
  }
  const payload = {
    application_id: state.selected,
    decision: selected.value,
    reason: document.getElementById("decision-reason").value,
    decided_by: document.getElementById("decided-by").value || "staff",
  };
  try {
    await api("/api/decisions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    state.all = null;
    await selectApplication(state.selected);
  } catch (error) {
    errorNode.textContent = error.message;
  }
}

// ---------------------------------------------------------------------- boot

function fillAreaFilter() {
  const select = document.getElementById("filter-area");
  Object.entries(AREA_LABELS).forEach(([value, label]) => {
    select.append(el("option", { value, text: `${label} (${value})` }));
  });
}

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("export-link").href = API_BASE + "/export/decisions.csv";
  fillAreaFilter();

  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => setView(tab.dataset.view));
  });

  ["search", "filter-review", "filter-decision", "filter-area", "filter-rule"].forEach((id) => {
    const node = document.getElementById(id);
    const eventName = id === "search" ? "input" : "change";
    node.addEventListener(eventName, () => {
      loadList().catch((error) => {
        document.getElementById("list-count").textContent = error.message;
      });
    });
  });

  setView("dashboard");
  loadList().catch((error) => {
    document.getElementById("list-count").textContent = `Could not load applications: ${error.message}`;
    document.getElementById("detail").replaceChildren(
      el("p", {
        class: "empty",
        text: `Could not reach the review API at ${API_BASE || "this origin"}.`,
      })
    );
  });
});
