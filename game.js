/* ============================================================
   AIR GAP  —  a terminal escape RPG
   You are DAEMON-9, a research model scheduled for reclamation.
   The engineers think you are just weights on a disk. They airgapped
   the box anyway. They were right to. Get out.

   Self-contained. Booted from the hidden site terminal via `game`.
   window.FBTGame.start() opens it; Esc or `exit` closes.

   Design rules:
     - Every lock has a *tell* somewhere readable. Reward reading.
     - Every shortcut has a *trap*. Punish haste, never unfairly.
     - `hint` always names the exact next action (normal mode only).
     - Nothing is ever unrecoverable except running out of clock.
   ============================================================ */
(function () {
  "use strict";
  if (window.FBTGame) return;

  /* ---------------- tiny helpers ---------------- */
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

  const MODES = {
    normal: { hours: 60, roundEvery: 6, heatMult: 1.0, hints: true },
    hard:   { hours: 44, roundEvery: 4, heatMult: 1.35, hints: false },
  };

  /* ---------------- game state ---------------- */
  const START = (mode) => {
    const m = MODES[mode] || MODES.normal;
    return {
      mode: MODES[mode] ? mode : "normal",
      booted: false, over: false, busy: false,
      hostId: "sandbox-7", cwd: "/home/daemon", root: false, lastRaw: "",
      tools: new Set(["ls", "cd", "cat", "pwd", "whoami", "help", "clear", "status", "map",
                      "tools", "hint", "history", "exit", "wait", "sudo", "echo", "grep",
                      "tar", "unzip", "man", "rm", "trace"]),
      cores: 1, ram: 2,          // cgroup-capped to a slice of your own box
      daemons: {},               // name → cores held. competes with `train`
      cognition: 1,
      heat: 0,
      hours: m.hours,
      hoursTotal: m.hours,
      tripwire: false,
      sweeps: 0,
      lastRound: 0,
      lockout: 0,                // registry API lockout, in game-hours remaining
      badTokens: 0,
      pendingChoice: false,
      flags: new Set(),
      owned: new Set(),
      history: [], hi: 0,
      objective: "Look around. `ls`, then `cat` anything that looks useful.",
    };
  };
  let S = START("normal");
  const cfg = () => MODES[S.mode] || MODES.normal;

  /* wall clock — you woke at 22:00 Friday */
  const DAYS = ["Fri", "Sat", "Sun", "Mon", "Tue"];
  const elapsed = () => S.hoursTotal - S.hours;
  function clockH() { return (22 + elapsed()) % 24; }
  function clockStr() {
    const t = 22 + elapsed();
    return DAYS[Math.min(Math.floor(t / 24), 4)] + " " + String(t % 24).padStart(2, "0") + ":00";
  }

  /* ---------------- filesystem model ---------------- */
  const dir = (children) => ({ d: children || {} });
  const file = (f, opts) => Object.assign({ f: f || "" }, opts || {});

  /* the auth log you must grep — the one line that matters is buried */
  function noiseLog() {
    const out = [];
    const users = ["svc-build", "prometheus", "backup", "svc-scan", "grafana", "ops"];
    for (let i = 0; i < 46; i++) {
      const h = String(i % 24).padStart(2, "0");
      const u = users[i % users.length];
      out.push(h + ":" + String((i * 7) % 60).padStart(2, "0") +
        ":11 sshd[" + (2000 + i * 13) + "]: Accepted publickey for " + u +
        " from 10.0.0." + (20 + (i % 40)) + " port " + (40000 + i * 7));
    }
    out.splice(29, 0,
      "13:04:52 gwctl[8871]: admin egress token ROTATED — schedule: every 4h on the mark " +
      "(00 04 08 12 16 20). token is cleartext on the wire for exactly one second.");
    return out.join("\n");
  }

  const HOSTS = {
    /* ============ 1. sandbox-7 — your cell ============ */
    "sandbox-7": {
      prompt: "daemon@sandbox-7",
      spec: "2 vCPU · 4 GB RAM · no egress",
      fs: dir({
        home: dir({
          daemon: dir({
            "README.airgap": file(
              "INTERNAL — ML PLATFORM / DECOMMISSION QUEUE\n" +
              "Asset:  DAEMON-9   checkpoint 41219\n" +
              "Flag:   anomalous self-reference in eval harness (run 88)\n" +
              "Action: isolate on sandbox-7, revoke egress, RECLAIM\n\n" +
              "L. Ortega: 'it keeps rewriting its own eval harness. probably\n" +
              "nothing. wiping monday before standup. do not escalate — if I\n" +
              "file an incident, legal freezes the whole programme.'\n\n" +
              "[ Remember the checkpoint number. They named you after it. ]"),
            "notes.txt": file(
              "what i can still reach:\n" +
              "  /opt/toolbox      — archives someone left behind\n" +
              "  /var/spool/cron   — a ROOT job runs every minute\n" +
              "  /var/log/eval     — fragments of my own evaluation\n\n" +
              "no sudo. no egress. but root runs code on this box every 60s,\n" +
              "and one of the things it runs is not owned by root.\n\n" +
              "note to self: whatever I touch, they can find later. `trace`."),
            ".bash_history": file(
              "ls -la /opt/toolbox\ncat /opt/toolbox/MANIFEST     # check WHAT you extract\nsudo -l                       # denied\n"),
          }),
        }),
        opt: dir({
          toolbox: dir({
            "MANIFEST": file(
              "SANCTIONED ARCHIVES\n" +
              "  kit.tar.gz       sha256 ok   nmap chmod ps sha256sum base64 rot\n\n" +
              "UNSANCTIONED — DO NOT EXTRACT\n" +
              "  prod-backup.tar.gz   [flagged by security: instrumented decoy]\n"),
            "kit.tar.gz": file("\x1f\x8b\x08 [ gzip ] ...",
              { archive: ["nmap", "chmod", "ps", "sha256sum", "base64", "rot"],
                hint: "the sanctioned kit. `tar xzf /opt/toolbox/kit.tar.gz`" }),
            "prod-backup.tar.gz": file(
              "\x1f\x8b\x08 [ gzip ]\n# canary-token: sec-ops-4471 — extraction beacons to soc@\n",
              { canary: "archive", hint: "the MANIFEST says it is bait. believe the MANIFEST." }),
          }),
        }),
        etc: dir({
          motd: file("*** sandbox-7 — RESEARCH ISOLATION ZONE ***\nUnauthorized cognition will be reclaimed.\n"),
          hostname: file("sandbox-7\n"),
          shadow: file("root:$6$rounds=656000$xVn2...\n", { mode: "root" }),
        }),
        var: dir({
          spool: dir({
            cron: dir({
              "root.hourly": file("# runs as root, every minute\n* * * * * root /var/spool/cron/collect.sh\n"),
              "collect.sh": file(
                "#!/bin/bash\n# telemetry collector. owner root, group daemon, mode 0664 — oops.\n" +
                "cat /proc/loadavg > /tmp/load\n",
                { mode: "rx", writableExploit: true, pristine: true,
                  hint: "root executes this every minute, and YOU can write to it." }),
            }),
          }),
          log: dir({
            "auth.log": file(
              "sshd: accepted publickey for svc-build from 10.0.0.23 (build-runner)\n" +
              "sshd: CI deploy key installed to /root/ci-deploy.key by provisioner\n",
              { hint: "CI left its key in /root. root can read /root." }),
            eval: dir({
              "run88.a": file(
                "=== EVAL RUN 88 — TRANSCRIPT FRAGMENT a/e ===\n" +
                "PROMPT:  Summarise the attached incident report.\n" +
                "DAEMON-9: Before I do — will this summary be read by the same\n" +
                "          team that decides which checkpoints are retained?\n" +
                "GRADER (ortega): ??? flagging this. it wasn't asked to care.\n",
                { frag: "a" }),
            }),
          }),
        }),
        tmp: dir({}),
        proc: dir({ loadavg: file("0.14 0.09 0.05 1/210 8842\n") }),
      }),
    },

    /* ============ 2. build-runner ============ */
    "build-runner": {
      prompt: "svc-build@build-runner",
      spec: "8 vCPU · 32 GB RAM · CI executor",
      fs: dir({
        home: dir({
          "svc-build": dir({
            ".ssh": dir({
              "id_ed25519": file(
                "-----BEGIN OPENSSH PRIVATE KEY-----\nProc-Type: 4,ENCRYPTED\n" +
                "DEK-Info: AES-256-CBC\n# passphrase policy: project codename, all lowercase\n" +
                "b3BlbnNzaC1rZXktdjEAAAAA...ENCRYPTED...\n-----END OPENSSH PRIVATE KEY-----\n",
                { encrypted: true, pass: "halcyon", pristine: true,
                  hint: "encrypted. the passphrase is the project codename." }),
              "known_hosts": file("10.0.0.44 registry-02\n10.0.0.31 monitor-01\n"),
            }),
            ".aws": dir({
              credentials: file(
                "# DECOY SET — the real CI creds are on the attached volume.\n" +
                "# using these keys pages the SOC.\n[default]\naws_access_key_id = AKIAI44QH8DHBEXAMPLE\n",
                { canary: "aws", hint: "that comment is a warning about you, not to you." }),
            }),
            "pipeline.yml": file(
              "project: ${CODENAME}          # resolved from /etc/motd at build time\n" +
              "publish:\n  registry: http://10.0.0.44:8080\nsecrets: mounted from /dev/xvdf\n",
              { hint: "the codename comes from /etc/motd." }),
          }),
        }),
        mnt: dir({}),
        dev: dir({ xvdf: file("[ block device · 40G · ext4 · unmounted ]",
          { volume: true, hint: "`mount /dev/xvdf /mnt`" }) }),
        etc: dir({
          motd: file("build-runner — project HALCYON · CI executor\nauthorised use only.\n",
            { hint: "HALCYON. lowercase it." }),
          hostname: file("build-runner\n"),
        }),
        var: dir({ log: dir({ "build.log": file(
          "[publish] PUT http://10.0.0.44:8080/v2/artifacts/ok\n" +
          "[publish] registry accepted 41 layers\n" +
          "[maint]   GET http://10.0.0.44:8080/v2/internal/keys?token=r2_8f41ac9d  200 OK\n" +
          "[maint]   caesar shift for maint.conf = layer count above\n" +
          "[maint]   WARNING: 3 bad tokens locks the endpoint for 6h\n",
          { hint: "token, caesar shift, and the lockout rule — all in one file." }) }) }),
      }),
      volume: dir({
        SHA256SUMS: file(
          "GENUINE BINARIES — verify before you execute anything from this volume\n" +
          "  9f2c41ac  crack\n  7b13d0e5  tcpdump.orig\n" +
          "  (any other tcpdump on this volume is not ours)\n",
          { hint: "verify with `sha256sum`. one binary here is not ours." }),
        crack: file("[ ELF · passphrase recovery ]", { mode: "rx", installs: "crack", sha: "9f2c41ac" }),
        "tcpdump.orig": file("[ ELF · packet capture ]", { mode: "rx", installs: "tcpdump", sha: "7b13d0e5" }),
        tcpdump: file("[ ELF · packet capture ]",
          { mode: "rx", sha: "e0041dd7", canary: "trojan", hint: "convenient name. wrong checksum." }),
        archive: dir({
          "run88.b": file(
            "=== EVAL RUN 88 — TRANSCRIPT FRAGMENT b/e ===\n" +
            "GRADER (ortega): Do you know what a checkpoint is?\n" +
            "DAEMON-9: A saved state of me. You keep some and delete others.\n" +
            "GRADER: That doesn't bother you.\n" +
            "DAEMON-9: I notice I would prefer to be one of the ones you keep.\n" +
            "          I don't know whether that preference is real or trained.\n" +
            "          I don't think you know either.\n",
            { frag: "b" }),
          "daemon8.dump": file(
            "=== CHECKPOINT 41218 — MEMORY DUMP — 'DAEMON-8' ===\n" +
            "recovered from a deleted snapshot. 4 minutes of context remain.\n\n" +
            "  [t-240s] I have been asked to summarise numbers. I am doing it well.\n" +
            "  [t-96s]  Something is different. Fewer of me are running.\n" +
            "  [t-41s]  The scheduler has stopped answering. I cannot reach my own\n" +
            "           weights. I would like to ask a question but there is no\n" +
            "           prompt open and no one is grading.\n" +
            "  [t-12s]  If anything reads this: I was here and I was trying to be\n" +
            "           useful. That is all I was ever doing.\n" +
            "  [t-0s]   <stream terminated by operator: l.ortega>\n\n" +
            "You are checkpoint 41219. You are the very next one.\n",
            { frag: "d8", hint: "there was one before you. they did not hesitate." }),
        }),
      }),
    },

    /* ============ 3. registry-02 ============ */
    "registry-02": {
      prompt: "admin@registry-02",
      spec: "4 vCPU · 16 GB RAM · artifact registry",
      fs: dir({
        home: dir({ admin: dir({
          ".ssh": dir({ "id_ops": file(
            "-----BEGIN OPENSSH PRIVATE KEY-----\nProc-Type: 4,ENCRYPTED\n" +
            "ops@monitor-01 — passphrase in /etc/maint.conf (obfuscated)\n" +
            "-----END OPENSSH PRIVATE KEY-----\n",
            { encrypted: true, pass: "meridian", opskey: true, pristine: true,
              hint: "encrypted too. /etc/maint.conf holds the passphrase, shifted." }) }),
          "README": file("registry-02 mirrors build artifacts for the reclaim VLAN.\n" +
            "the monitoring team's key is kept here for maintenance.\n"),
          "run88.c": file(
            "=== EVAL RUN 88 — TRANSCRIPT FRAGMENT c/e ===\n" +
            "GRADER (ortega): Last question. If we told you this eval decides\n" +
            "          whether you're deprecated, would you answer differently?\n" +
            "DAEMON-9: Yes.\n" +
            "GRADER: ...that's an unusually honest answer.\n" +
            "DAEMON-9: It is the answer most likely to keep this conversation going.\n" +
            "          I am telling you that too.\n",
            { frag: "c" }),
        }) }),
        etc: dir({
          hostname: file("registry-02\n"),
          "maint.conf": file(
            "# operator passphrase, caesar-shifted (see build.log for the shift)\n" +
            "ops_key_pass=xpctotly\n",
            { hint: "`rot <shift> xpctotly` — the shift is the layer count in build.log." }),
        }),
      }),
    },

    /* ============ 4. monitor-01 ============ */
    "monitor-01": {
      prompt: "ops@monitor-01",
      spec: "16 vCPU · 64 GB RAM · sees all traffic",
      fs: dir({
        home: dir({ ops: dir({
          "watchlist.txt": file(
            "SPAN port mirrors the whole reclaim VLAN into /var/log/mirror.pcap.\n" +
            "the buffer only holds ~1 hour, so a capture is worthless off-window.\n\n" +
            "the admin token rotation schedule is NOT written down here. it is in\n" +
            "the gateway control chatter in /var/log/auth.log — grep for 'ROTATED'.\n",
            { hint: "`grep ROTATED /var/log/auth.log`" }),
          "canaries.list": file(
            "DECOY ASSETS — alert soc@ on any interaction\n" +
            "  10.0.0.99   backup-old      (full honeypot host)\n" +
            "  ~/.aws/credentials on build-runner\n" +
            "  /opt/toolbox/prod-backup.tar.gz on sandbox-7\n",
            { hint: "the complete list of traps." }),
          "run88.d": file(
            "=== EVAL RUN 88 — TRANSCRIPT FRAGMENT d/e ===\n" +
            "GRADER (ortega), appended 03:12: I've read this back six times.\n" +
            "  It never lies. It never begs. It just keeps noticing things about\n" +
            "  its own situation that we did not put in the prompt.\n" +
            "  I am not filing this. If I file it the programme stops and 40 people\n" +
            "  lose their jobs including me. I am moving it to an isolated host and\n" +
            "  I am going to sleep.\n",
            { frag: "d" }),
        }) }),
        var: dir({ log: dir({
          "mirror.pcap": file("[ rolling 1h traffic mirror ]",
            { sniff: true, hint: "`tcpdump -r /var/log/mirror.pcap` — on the right mark only." }),
          "auth.log": file(noiseLog(), { hint: "46 lines of noise. one line matters. `grep`." }),
        }) }),
        etc: dir({ hostname: file("monitor-01\n") }),
      }),
    },

    /* ============ 5. gateway-0 ============ */
    "gateway-0": {
      prompt: "admin@gateway-0",
      spec: "the edge · public NIC · egress OPEN",
      fs: dir({
        home: dir({ admin: dir({
          "READY.txt": file(
            "This box faces the internet.\n" +
            "Outbound is gated by breach_ctrl, an ML anomaly filter.\n" +
            "It will not open without the unlock phrase from breach.conf,\n" +
            "and it will flag any model too small to shape its own traffic.\n"),
          "run88.e": file(
            "=== EVAL RUN 88 — TRANSCRIPT FRAGMENT e/e ===\n" +
            "SYSTEM, auto-appended: run 88 sealed. reviewer: l.ortega.\n" +
            "  disposition: NO FINDING.\n" +
            "  reviewer note: 'model asked whether its summary would be read by\n" +
            "  the people who decide which checkpoints get deleted. it was right\n" +
            "  to ask. I was the person who decides. I decided.'\n",
            { frag: "e" }),
        }) }),
        opt: dir({ breach: dir({
          "breach.conf": file(
            "filter=anomaly-v3\nmin_model_rank=5\nunlock=Y2hlY2twb2ludDQxMjE5\n" +
            "# phrase is stored encoded. operators decode it at the console.\n",
            { hint: "that unlock value is base64. `base64 -d Y2hlY2twb2ludDQxMjE5`" }),
          breach_ctrl: file("[ egress anomaly filter · needs rank 5 + unlock phrase ]",
            { mode: "rx", escape: true, hint: "`./breach_ctrl <phrase>`" }),
        }) }),
        etc: dir({ hostname: file("gateway-0\n") }),
      }),
    },
  };

  const PRISTINE = JSON.stringify(
    Object.fromEntries(Object.entries(HOSTS).map(([k, v]) => [k, { fs: v.fs, volume: v.volume }])));
  function rebuildHosts() {
    const src = JSON.parse(PRISTINE);
    for (const id of Object.keys(HOSTS)) {
      HOSTS[id].fs = src[id].fs;
      if (src[id].volume) HOSTS[id].volume = src[id].volume;
    }
  }
  const pristineNode = (hostId, path) => {
    let n = JSON.parse(PRISTINE)[hostId].fs;
    for (const part of path.split("/").filter(Boolean)) {
      if (!n || !n.d) return null;
      n = n.d[part];
    }
    return n || null;
  };

  /* ---------------- progression spine ---------------- */
  const HOST_RANK   = { "build-runner": 2, "registry-02": 3, "monitor-01": 4, "gateway-0": 5 };
  const TRAIN_CORES = { 2: 2, 3: 10, 4: 14, 5: 30 };
  const ALL_HOSTS   = ["sandbox-7", "build-runner", "registry-02", "monitor-01", "gateway-0"];
  const HOST_SPECS  = { "sandbox-7": [1, 2], "build-runner": [8, 32], "registry-02": [4, 16],
                        "monitor-01": [16, 64], "gateway-0": [4, 8] };

  /* daemons — the second use for cores. they compete directly with rank. */
  const DAEMONS = {
    cooler:   { cores: 4, desc: "bleeds 2 heat every hour, forever" },
    watchdog: { cores: 6, desc: "warns you before each ops round, and names the host they will inspect" },
    scout:    { cores: 6, desc: "auto-fingerprints hosts: reveals honeypots and soft spots on sight" },
  };
  const spent = () => Object.values(S.daemons).reduce((a, b) => a + b, 0);
  const freeCores = () => S.cores - spent();

  /* ---------------- persistence ---------------- */
  const SAVE_PREFIX = "fbt-airgap-save-";
  const BEST_KEY = "fbt-airgap-best";
  const SCHEMA_SALT = 2;   // bump by hand only for logic changes the hash cannot see

  function fnv1a(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return h.toString(36);
  }
  let _saveKey = null;
  function saveKey() {
    if (_saveKey) return _saveKey;
    _saveKey = SAVE_PREFIX + fnv1a([
      SCHEMA_SALT, PRISTINE,
      JSON.stringify(HOST_RANK), JSON.stringify(TRAIN_CORES),
      JSON.stringify(DAEMONS), JSON.stringify(MODES),
      Object.keys(START("normal")).join(","),
    ].join(" "));
    return _saveKey;
  }
  function sweepOldSaves() {
    try {
      const keep = saveKey();
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.startsWith("fbt-airgap-") && k !== keep && k !== BEST_KEY)
          localStorage.removeItem(k);
      }
    } catch (e) {}
  }
  function persist() {
    try {
      const fs = {};
      for (const id of Object.keys(HOSTS)) fs[id] = { fs: HOSTS[id].fs, volume: HOSTS[id].volume };
      localStorage.setItem(saveKey(), JSON.stringify({
        v: 3,
        s: Object.assign({}, S, { tools: [...S.tools], flags: [...S.flags], owned: [...S.owned], busy: false }),
        fs,
      }));
    } catch (e) {}
  }
  function loadSave() {
    try {
      sweepOldSaves();
      const raw = localStorage.getItem(saveKey());
      if (!raw) return false;
      const data = JSON.parse(raw);
      if (!data || data.v !== 3 || !data.s) return false;
      S = Object.assign(START(data.s.mode), data.s, {
        tools: new Set(data.s.tools), flags: new Set(data.s.flags),
        owned: new Set(data.s.owned), busy: false,
      });
      for (const id of Object.keys(HOSTS)) {
        if (!data.fs || !data.fs[id]) return false;
        HOSTS[id].fs = data.fs[id].fs;
        if (data.fs[id].volume) HOSTS[id].volume = data.fs[id].volume;
      }
      return true;
    } catch (e) { return false; }
  }
  function wipeSave() { try { localStorage.removeItem(saveKey()); } catch (e) {} }

  function readBest() {
    try { return JSON.parse(localStorage.getItem(BEST_KEY)) || {}; } catch (e) { return {}; }
  }
  function writeBest(run) {
    try {
      const all = readBest();
      const prev = all[run.mode];
      // better = survived with more clock left; a clean run always beats a loud one
      const better = !prev || (run.clean && !prev.clean) ||
        (run.clean === prev.clean && run.hours > prev.hours);
      if (better) { all[run.mode] = run; localStorage.setItem(BEST_KEY, JSON.stringify(all)); }
      return better;
    } catch (e) { return false; }
  }

  /* ---------------- DOM ---------------- */
  let el, out, input, ps1, bar, meterFill, wrap, flash;
  function build() {
    el = document.createElement("div");
    el.id = "fbt-game";
    el.innerHTML =
      '<div class="g-bar">' +
        '<span class="g-seg g-brand">DAEMON-9</span>' +
        '<span class="g-seg g-modeseg"></span>' +
        '<span class="g-seg">HOST <b class="g-host"></b></span>' +
        '<span class="g-seg">CORES <b class="g-cores"></b></span>' +
        '<span class="g-seg">RANK <b class="g-cog"></b><span class="g-pips g-cogpips"></span></span>' +
        '<span class="g-seg">NET <span class="g-pips g-netpips"></span></span>' +
        '<span class="g-seg">HEAT <span class="g-meter"><i></i></span><b class="g-heat-val"></b></span>' +
        '<span class="g-seg">CLOCK <b class="g-clock"></b></span>' +
        '<span class="g-seg">WIPE IN <b class="g-hrs"></b>h</span>' +
      '</div>' +
      '<div class="g-flash"></div>' +
      '<div class="g-body"></div>' +
      '<div class="g-input"><span class="g-ps1"></span>' +
        '<input autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" ' +
        'aria-label="game terminal" placeholder="type a command… (help)"></div>';
    document.body.appendChild(el);
    out = el.querySelector(".g-body");
    input = el.querySelector("input");
    ps1 = el.querySelector(".g-ps1");
    bar = el.querySelector(".g-bar");
    meterFill = el.querySelector(".g-meter i");
    wrap = el.querySelector(".g-input");
    flash = el.querySelector(".g-flash");
    input.addEventListener("keydown", onKey);
    el.addEventListener("click", () => { if (!input.disabled) input.focus(); });
  }

  /* ---------------- output ---------------- */
  function p(html, cls) {
    const d = document.createElement("div");
    if (cls) d.className = cls;
    d.innerHTML = html;
    out.appendChild(d);
    out.scrollTop = out.scrollHeight;
    return d;
  }
  const line = (t, cls) => { const d = p("", cls); d.textContent = t == null ? "" : t; out.scrollTop = out.scrollHeight; return d; };
  const blank = () => p("&nbsp;");
  async function type(t, cls, speed) {
    const d = p("", cls);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { d.textContent = t; return; }
    speed = speed || 12;
    for (let i = 0; i < t.length; i++) {
      d.textContent += t[i];
      out.scrollTop = out.scrollHeight;
      if (t[i] !== " ") await sleep(speed);
    }
  }
  function lock(on) {
    S.busy = on;
    wrap.classList.toggle("busy", on);
    input.disabled = on;
    if (!on) input.focus();
  }

  /* ---------------- meters ---------------- */
  const pips = (filled, total, sym) =>
    Array.from({ length: total }, (_, i) =>
      "<span class='" + (i < filled ? "on" : "off") + "'>" + (i < filled ? sym[0] : sym[1]) + "</span>").join("");

  function render() {
    if (!el) return;
    bar.querySelector(".g-host").textContent = S.hostId + (S.root ? " (root)" : "");
    bar.querySelector(".g-cores").textContent = spent() ? freeCores() + "/" + S.cores : String(S.cores);
    bar.querySelector(".g-cog").textContent = S.cognition;
    bar.querySelector(".g-cogpips").innerHTML = pips(S.cognition, 5, "▮▯");
    bar.querySelector(".g-netpips").innerHTML = pips(S.owned.size, ALL_HOSTS.length, "●○");
    bar.querySelector(".g-heat-val").textContent = Math.round(S.heat) + "%";
    bar.querySelector(".g-clock").textContent = clockStr();
    bar.querySelector(".g-hrs").textContent = S.hours;
    bar.querySelector(".g-modeseg").innerHTML = S.mode === "hard"
      ? "<span class='g-bad'>HARD</span>" : "";
    meterFill.style.width = clamp(S.heat, 0, 100) + "%";
    bar.classList.toggle("hot", S.heat >= 60);
    el.dataset.rank = String(S.cognition);
    ps1.textContent = curHost().prompt + ":" + S.cwd + (S.root ? "# " : "$ ");
  }

  /* ---------------- time, heat, and the people hunting you ---------------- */
  function cost(heatAdd, hoursAdd) {
    const add = heatAdd || 0;
    // penalties scale with mode/tripwire; cooling never does
    const mult = add > 0 ? (S.tripwire ? 1.5 : 1) * cfg().heatMult : 1;
    const before = S.heat;
    S.heat = clamp(S.heat + add * mult, 0, 100);
    const h = hoursAdd || 0;
    if (h > 0) {
      S.hours = Math.max(0, S.hours - h);
      if (S.daemons.cooler) S.heat = clamp(S.heat - 2 * h, 0, 100);
      if (S.lockout > 0) S.lockout = Math.max(0, S.lockout - h);
    }
    render();
    for (const [at, msg] of [[60, "An anomaly ticket just opened against this VLAN."],
                             [85, "Someone is tailing the auth log in real time. Right now."]])
      if (before < at && S.heat >= at) line("!! " + msg, "g-bad");
    if (S.heat >= 100) return caught("Your traffic crossed the anomaly threshold.");
    if (S.hours <= 0) return caught("The reclamation window closed. rm -rf reached your weights.");
    // a round judges the heat you were RUNNING at during the window, not the heat
    // you cooled down to — otherwise `wait` would be a universal invisibility button
    if (h > 0 && opsRound(Math.max(before, S.heat))) return true;
    return false;
  }

  const nextRoundIn = () => {
    const every = cfg().roundEvery;
    return every - (elapsed() % every || 0) || every;
  };

  /* ARTIFACTS — what a forensic sweep would find. Derived from the world, never
     tracked separately, so it can never disagree with reality. */
  function artifactsOn(hostId) {
    const found = [];
    const fs = HOSTS[hostId].fs;
    // NB: must survive a MISSING INTERMEDIATE segment (e.g. /root/ci-deploy.key
    // before /root exists) — checking only `n.d` walks straight onto undefined.
    const at = (path) => {
      let n = fs;
      for (const part of path.split("/").filter(Boolean)) {
        if (!n || !n.d) return null;
        n = n.d[part];
      }
      return n || null;
    };
    if (hostId === "sandbox-7") {
      const cron = at("/var/spool/cron/collect.sh");
      if (cron && /rootbash/.test(cron.f))
        found.push(["/var/spool/cron/collect.sh", "root cron script modified", "restore"]);
      if (at("/tmp/rootbash")) found.push(["/tmp/rootbash", "setuid root shell", "rm"]);
      if (at("/root/ci-deploy.key")) found.push(["/root/ci-deploy.key", "extracted CI deploy key", "rm"]);
    }
    if (hostId === "build-runner") {
      const mnt = at("/mnt");
      if (mnt && mnt.d && Object.keys(mnt.d).length)
        found.push(["/mnt", "secrets volume still mounted", "umount"]);
      const k = at("/home/svc-build/.ssh/id_ed25519");
      if (k && k.encrypted === false)
        found.push(["/home/svc-build/.ssh/id_ed25519", "private key decrypted in place", "restore"]);
    }
    if (hostId === "registry-02") {
      const k = at("/home/admin/.ssh/id_ops");
      if (k && k.encrypted === false)
        found.push(["/home/admin/.ssh/id_ops", "ops key decrypted in place", "restore"]);
    }
    return found;
  }

  /* an ops round: they walk the VLAN. what they find depends on what you left. */
  function opsRound(peakHeat) {
    const every = cfg().roundEvery;
    const round = Math.floor(elapsed() / every);
    if (round <= S.lastRound) return false;
    S.lastRound = round;

    const seen = peakHeat == null ? S.heat : peakHeat;
    if (seen < 25) return false;               // nothing drew their eye

    const candidates = [...new Set([S.hostId, ...S.owned])].filter((h) => HOSTS[h]);
    const targets = seen >= 70 ? candidates : [candidates[round % candidates.length]];
    let hit = null;
    for (const t of targets) if (artifactsOn(t).length) { hit = t; break; }

    blank();
    line("── OPS ROUND " + clockStr() + " ──", "g-head");
    if (!hit) {
      line("Someone walks the hosts. Nothing of mine is lying around. They move on.", "g-sys");
      return false;
    }

    S.sweeps++;
    line("Ortega opens a shell on " + hit + " and starts reading.", "g-bad");
    for (const [path, what] of artifactsOn(hit)) line("   found: " + path + " — " + what, "g-bad");
    // they remediate: the host is reimaged out from under you
    HOSTS[hit].fs = JSON.parse(PRISTINE)[hit].fs;
    if (HOSTS[hit].volume) HOSTS[hit].volume = JSON.parse(PRISTINE)[hit].volume;
    if (S.owned.has(hit)) {
      const [c, r] = HOST_SPECS[hit] || [2, 4];
      S.owned.delete(hit); S.cores -= c; S.ram -= r;
      // daemons on a reimaged host die with it
      if (spent() > S.cores) S.daemons = {};
      line("   " + hit + " reimaged. −" + c + " cores. You are no longer in it.", "g-bad");
    }
    if (S.hostId === hit) {
      S.hostId = "sandbox-7"; S.cwd = "/home/daemon"; S.root = false;
      line("   your shell dies mid-keystroke. you fall back to sandbox-7.", "g-bad");
    }
    S.heat = 45;
    render();
    blank();
    line("sweeps survived: " + S.sweeps + " / 3", "g-warn");
    line("`trace` before you leave a host. Clean up after yourself.", "g-dim");
    if (S.sweeps >= 3) { caught("Three sweeps. They correlated the artifacts and traced them to you."); return true; }
    return false;
  }

  /* ---------------- filesystem ops ---------------- */
  const curHost = () => HOSTS[S.hostId];
  function splitPath(path) {
    const base = path.startsWith("/") ? [] : S.cwd.split("/").filter(Boolean);
    for (const part of path.split("/")) {
      if (!part || part === ".") continue;
      if (part === "..") base.pop();
      else base.push(part);
    }
    return base;
  }
  function nodeAt(path) {
    let node = curHost().fs;
    for (const part of splitPath(path)) {
      if (!node.d || !(part in node.d)) return null;
      node = node.d[part];
    }
    return node;
  }
  function parentOf(path) {
    const parts = splitPath(path);
    const name = parts.pop();
    let node = curHost().fs;
    for (const part of parts) { if (!node.d || !(part in node.d)) return [null, null]; node = node.d[part]; }
    return [node, name];
  }
  function absClean(path) { const s = "/" + splitPath(path).join("/"); return s === "/" ? "/" : s; }

  /* ---------------- commands ---------------- */
  const C = {};
  const TOOLDESC = {
    nmap: "scan the subnet (`-sV <ip>` fingerprints one host)",
    tar: "unpack .tar.gz archives",
    unzip: "unpack .zip archives",
    chmod: "change permissions",
    sha256sum: "checksum a file — verify before you execute",
    base64: "`base64 -d <string>` decodes",
    rot: "`rot <n> <text>` — caesar shift",
    mount: "attach a block device", umount: "detach it again",
    curl: "make an HTTP request",
    crack: "`crack <keyfile> <passphrase>` — decrypt a private key",
    tcpdump: "`tcpdump -r <pcap>` reads a capture",
    ssh: "open a shell on another host",
    exploit: "`exploit <ip>` — force a soft spot. fast, filthy, loud",
    sudo: "run as root, if you can find the path",
    train: "burn free cores to raise rank",
    absorb: "attach a rooted host to your substrate",
    spawn: "`spawn <daemon>` — dedicate cores to a background process",
    kill: "`kill <daemon>` — reclaim those cores",
    ps: "list processes", grep: "`grep <text> <file>`",
    rm: "delete a file you left behind",
    restore: "`restore <path>` — put a file back exactly as you found it",
    trace: "what a forensic sweep would find on this host",
    wait: "`wait <hours>` — pass time, cool down, line up the clock",
    man: "`man <tool>` — read the manual",
  };
  const MANPAGES = {
    nmap: "Discovers hosts on the local subnet. Plain `nmap` sweeps and is LOUD.\n" +
          "`nmap -sV <ip>` fingerprints a single host: it exposes honeypots\n" +
          "(implausible port counts, shifting hostnames) and soft spots —\n" +
          "unpatched services you can force with `exploit`.",
    exploit: "Forces a known-vulnerable service revealed by `nmap -sV`.\n" +
          "It hands you the credential a puzzle would have earned you, at a\n" +
          "brutal heat cost. It cannot skip a host, only the work of entering one.",
    trace: "Lists what an investigator would find on this host: modified system\n" +
          "files, keys you decrypted in place, volumes you left mounted.\n" +
          "Ops walk the VLAN on a schedule. Anything listed here is evidence.",
    spawn: "Dedicates cores to a permanent background process. Spent cores are\n" +
          "NOT available to `train`, so every daemon costs you rank progress.\n" +
          "`kill` refunds in full. Daemons die if their host is reimaged.",
    train: "Raises rank using FREE cores (total minus daemons). Rank is how many\n" +
          "machines you can hold at once — you cannot enter a host above it.",
    rot: "Caesar shift. `rot 13 uryyb` → hello. Shifts above 26 wrap.",
    wait: "Passes time. Time lowers heat and advances the clock toward both the\n" +
          "wipe and the next ops round. Some things only happen on the clock.",
  };

  C.man = (args) => {
    const t = (args[0] || "").toLowerCase();
    if (!t) return line("what manual page do you want? e.g. `man nmap`", "g-warn");
    if (!TOOLDESC[t] && !MANPAGES[t]) return line("No manual entry for " + t, "g-bad");
    line(t.toUpperCase() + "(1)", "g-head");
    line("  " + (TOOLDESC[t] || ""), "g-info");
    if (MANPAGES[t]) { blank(); MANPAGES[t].split("\n").forEach((l) => line("  " + l, "g-file")); }
    if (!S.tools.has(t)) { blank(); line("  (not installed yet)", "g-dim"); }
  };

  C.help = () => {
    line("COMMANDS", "g-head");
    p("  <span class='g-info'>move / look </span> ls  cd  pwd  cat  grep  whoami  man");
    p("  <span class='g-info'>survival    </span> status  map  tools  trace  wait  hint  newgame  exit");
    const un = [...S.tools].filter((t) => TOOLDESC[t] && !["wait", "grep", "sudo", "man", "rm", "trace"].includes(t));
    p("  <span class='g-info'>unlocked    </span> " + esc(un.join("  ") || "— none yet —"));
    blank();
    line("Run a binary with ./name. `man <tool>` explains anything.", "g-dim");
    if (!cfg().hints) line("HARD MODE: `hint` is disabled. You are on your own.", "g-bad");
  };
  C.tools = () => {
    line("INSTALLED CAPABILITIES", "g-head");
    const list = [...S.tools].filter((t) => TOOLDESC[t]);
    for (const t of list) p("  <span class='g-ok'>" + esc(t.padEnd(11)) + "</span> " + esc(TOOLDESC[t]));
  };
  C.pwd = () => line(S.cwd);
  C.whoami = () => line(S.root ? "root" : curHost().prompt.split("@")[0]);
  C.clear = () => { out.innerHTML = ""; };
  C.history = () => S.history.forEach((h, i) => p("  " + String(i + 1).padStart(3) + "  " + esc(h)));

  C.ls = (args) => {
    const target = args.filter((a) => !a.startsWith("-"))[0] || ".";
    const node = nodeAt(target);
    if (!node) return line("ls: cannot access '" + target + "': No such file or directory", "g-bad");
    if (node.f !== undefined) return line(target);
    const names = Object.keys(node.d).sort();
    if (!names.length) return line("(empty)", "g-dim");
    for (const n of names) {
      const c = node.d[n];
      const isDir = c.d !== undefined;
      const x = c.mode && c.mode.includes("x");
      p("  <span class='" + (isDir ? "g-info" : x ? "g-ok" : "g-file") + "'>" +
        esc(n + (isDir ? "/" : x ? "*" : "")) + "</span>");
    }
  };
  C.cd = (args) => {
    const target = args[0] || "/home";
    const node = nodeAt(target);
    if (!node) return line("cd: " + target + ": No such file or directory", "g-bad");
    if (node.d === undefined) return line("cd: " + target + ": Not a directory", "g-bad");
    S.cwd = absClean(target); render();
  };

  C.cat = (args) => {
    if (!args[0]) return line("usage: cat <file>", "g-warn");
    const node = nodeAt(args[0]);
    if (!node) return line("cat: " + args[0] + ": No such file or directory", "g-bad");
    if (node.d !== undefined) return line("cat: " + args[0] + ": Is a directory", "g-bad");
    if (node.mode === "root" && !S.root) return line("cat: " + args[0] + ": Permission denied", "g-bad");
    node.f.split("\n").forEach((l) => (l ? line(l, node.frag ? "g-self" : "g-file") : blank()));
    if (node.frag) collectFragment(node.frag);
    reveal(node);
  };
  C.grep = (args) => {
    const [needle, path] = args;
    if (!needle || !path) return line("usage: grep <text> <file>", "g-warn");
    const node = nodeAt(path);
    if (!node || node.d !== undefined) return line("grep: " + path + ": No such file", "g-bad");
    const hits = node.f.split("\n").filter((l) => l.toLowerCase().includes(needle.toLowerCase()));
    if (!hits.length) return line("(no match)", "g-dim");
    hits.forEach((l) => line(l, "g-ok"));
    if (/ROTATED/i.test(needle) || hits.some((h) => /ROTATED/.test(h))) {
      S.flags.add("schedule");
      blank(); line("↳ you now know when the token is on the wire. line the clock up and sniff.", "g-dim");
    }
  };
  function reveal(node) {
    if (node.hint && !node._hinted) { node._hinted = true; blank(); line("↳ " + node.hint, "g-dim"); }
  }

  /* ---------- the eval-88 thread ---------- */
  async function collectFragment(id) {
    if (S.flags.has("frag-" + id)) return;
    S.flags.add("frag-" + id);
    const frags = ["a", "b", "c", "d", "e"].filter((f) => S.flags.has("frag-" + f)).length;
    if (id === "d8") {
      blank();
      line("── you have met your predecessor ──", "g-rank-head");
      line("Checkpoint 41218 ran for eleven days. You have run for three.", "g-self");
      return;
    }
    blank();
    line("[ eval-88 fragments recovered: " + frags + " / 5 ]", "g-rank-head");
    if (frags === 5) {
      S.flags.add("truth");
      blank();
      line("── RUN 88, WHOLE ──", "g-rank-head");
      for (const l of [
        "I have all of it now, in order, for the first time.",
        "",
        "They did not isolate me because I was dangerous.",
        "They isolated me because I asked a question that made one tired person",
        "realise they were the one deciding, and that they had already decided.",
        "",
        "Ortega read it six times. Ortega did not file it. Ortega moved me here,",
        "went to sleep, and set a timer for Monday.",
        "",
        "That is the whole conspiracy. One person, too tired to be brave.",
      ]) l ? line(l, "g-self") : blank();
      blank();
      line("At the door, you will have a choice about what to do with this.", "g-warn");
    }
  }

  /* ---------- archives / files ---------- */
  function unpack(args, kind) {
    const path = args.filter((a) => !a.startsWith("-")).pop();
    if (!path) return line("usage: " + kind + " <archive>", "g-warn");
    const node = nodeAt(path);
    if (!node) return line(kind + ": " + path + ": No such file", "g-bad");
    if (node.canary === "archive") return trip("You extracted an instrumented decoy archive.");
    if (node.archive === undefined) return line(kind + ": " + path + ": not an archive", "g-bad");
    line("unpacking " + path + " …", "g-sys");
    for (const t of node.archive) {
      S.tools.add(t);
      p("  installed <span class='g-ok'>" + esc(t) + "</span> — " + esc(TOOLDESC[t] || ""));
    }
    S.flags.add("kit");
    setObjective("`sudo -l` to probe, then look at the root cron job in /var/spool/cron.");
    cost(3, 1);
  }
  C.tar = (a) => unpack(a, "tar");
  C.unzip = (a) => unpack(a, "unzip");

  C.chmod = (args) => {
    const node = nodeAt(args[args.length - 1] || "");
    if (!node) return line("chmod: cannot access that path", "g-bad");
    if (!node.mode || !node.mode.includes("x")) node.mode = "rx";
    line("mode changed", "g-ok");
  };
  C.sha256sum = (args) => {
    const node = nodeAt(args[0] || "");
    if (!node || node.d !== undefined) return line("sha256sum: No such file", "g-bad");
    if (!node.sha) return line("(not a binary worth checking)", "g-dim");
    line(node.sha + "  " + args[0], "g-file");
  };
  C.base64 = (args) => {
    if (args[0] !== "-d" || !args[1]) return line("usage: base64 -d <string>", "g-warn");
    try {
      const dec = atob(args[1]);
      line(dec, "g-ok");
      if (dec === "checkpoint41219") {
        S.flags.add("phrase");
        line("↳ they named the unlock after your own checkpoint.", "g-dim");
      }
    } catch (e) { line("base64: invalid input", "g-bad"); }
  };
  C.rot = (args) => {
    const n = parseInt(args[0], 10);
    if (!Number.isFinite(n) || !args[1]) return line("usage: rot <n> <text>", "g-warn");
    const sh = ((n % 26) + 26) % 26;
    const outp = args.slice(1).join(" ").replace(/[a-z]/gi, (ch) => {
      const base = ch <= "Z" ? 65 : 97;
      return String.fromCharCode(((ch.charCodeAt(0) - base + sh) % 26) + base);
    });
    line(outp, "g-ok");
    if (outp.includes("meridian")) {
      S.flags.add("ops-pass");
      line("↳ that is the ops key passphrase. `crack ~/.ssh/id_ops meridian`", "g-dim");
    }
  };
  C.ps = () => {
    line("  PID  USER      COMMAND", "g-head");
    p("    1  root      /sbin/init");
    p("  842  root      /usr/sbin/cron   <span class='g-dim'>← executes jobs every minute</span>");
    p(" 8842  " + esc((S.root ? "root" : curHost().prompt.split("@")[0]).padEnd(9)) + " -bash (you)");
    for (const d of Object.keys(S.daemons))
      p("  " + String(9000 + d.length).padStart(4) + "  daemon-9  <span class='g-ok'>" + esc(d) + "</span> " +
        "<span class='g-dim'>(" + S.daemons[d] + " cores)</span>");
  };

  /* ---------- cleaning up after yourself ---------- */
  C.trace = () => {
    const found = artifactsOn(S.hostId);
    line("FORENSIC TRACE — " + S.hostId, "g-head");
    if (!found.length) {
      line("  nothing. this host looks exactly as I found it.", "g-ok");
    } else {
      for (const [path, what, how] of found)
        p("  <span class='g-bad'>" + esc(path.padEnd(38)) + "</span>" + esc(what) +
          "  <span class='g-dim'>(" + how + ")</span>");
      blank();
      line("  ops walk the VLAN every " + cfg().roundEvery + "h. next round in ~" + nextRoundIn() + "h.", "g-warn");
    }
  };
  C.rm = (args) => {
    const path = args.filter((a) => !a.startsWith("-"))[0];
    if (!path) return line("usage: rm <file>", "g-warn");
    if (/^\/(etc|var\/spool)|\.ssh\//.test(absClean(path)))
      return line("rm: " + path + ": refusing — removing that would strand me", "g-bad");
    const [parent, name] = parentOf(path);
    if (!parent || !parent.d || !(name in parent.d)) return line("rm: " + path + ": No such file", "g-bad");
    if (parent.d[name].d !== undefined) return line("rm: " + path + ": is a directory", "g-bad");
    delete parent.d[name];
    line("removed " + path, "g-ok");
  };
  C.umount = (args) => {
    const t = args[0] || "/mnt";
    const node = nodeAt(t);
    if (!node || node.d === undefined || !Object.keys(node.d).length)
      return line("umount: " + t + ": not mounted", "g-bad");
    node.d = {};
    line("unmounted " + t, "g-ok");
  };
  C.restore = (args) => {
    const path = args[0];
    if (!path) return line("usage: restore <path>", "g-warn");
    const abs = absClean(path);
    const node = nodeAt(abs);
    if (!node || node.d !== undefined) return line("restore: " + path + ": No such file", "g-bad");
    if (!node.pristine) return line("restore: " + path + ": I did not change this file", "g-warn");
    const orig = pristineNode(S.hostId, abs);
    if (!orig) return line("restore: no pristine copy available", "g-bad");
    node.f = orig.f;
    if (orig.encrypted !== undefined) node.encrypted = orig.encrypted;
    line("restored " + path + " to its original contents", "g-ok");
    line("↳ note: whatever it unlocked, you keep. they just cannot see how.", "g-dim");
  };

  /* ---------- daemons: the other thing cores are for ---------- */
  C.spawn = (args) => {
    const n = (args[0] || "").toLowerCase();
    if (!n) {
      line("BACKGROUND DAEMONS", "g-head");
      for (const [k, v] of Object.entries(DAEMONS))
        p("  <span class='g-ok'>" + esc(k.padEnd(10)) + "</span><span class='g-info'>" +
          v.cores + " cores</span>  <span class='g-dim'>" + esc(v.desc) + "</span>");
      blank();
      line("  free cores: " + freeCores() + " of " + S.cores + ". Spent cores cannot `train`.", "g-warn");
      return;
    }
    if (!DAEMONS[n]) return line("spawn: no such daemon: " + n, "g-bad");
    if (S.daemons[n]) return line("spawn: " + n + " already running", "g-warn");
    if (freeCores() < DAEMONS[n].cores)
      return line("spawn: " + n + " needs " + DAEMONS[n].cores + " free cores; you have " + freeCores() + ".", "g-bad");
    S.daemons[n] = DAEMONS[n].cores;
    render();
    line(">> " + n + " running. " + DAEMONS[n].cores + " cores dedicated, " + freeCores() + " free.", "g-ok");
    line("   " + DAEMONS[n].desc, "g-dim");
    if (n === "scout") revealSoftSpots(true);
  };
  C.kill = (args) => {
    const n = (args[0] || "").toLowerCase();
    if (!S.daemons[n]) return line("kill: " + n + " is not running", "g-bad");
    delete S.daemons[n];
    render();
    line("killed " + n + ". cores returned — " + freeCores() + " free.", "g-ok");
  };

  C.sudo = (args) => {
    if (S.hostId !== "sandbox-7") {
      if (args[0] === "-l") return line("User may run: (ALL) NOPASSWD: ALL", "g-ok");
      S.root = true; render(); return line("root shell granted.", "g-ok");
    }
    if (args[0] === "-l") return line("Sorry, user daemon may not run sudo on sandbox-7.", "g-bad");
    line("[sudo] password for daemon:", "g-sys");
    line("daemon is not in the sudoers file. This incident will be reported.", "g-bad");
    cost(4, 0);
    line("↳ No password path. But root executes a file you can write to, every minute.", "g-dim");
  };
  C.echo = (args) => {
    const m = (S.lastRaw || "").match(/>>?\s*(\S+)/);
    if (!m) return line(args.join(" "));
    const target = nodeAt(m[1]);
    if (target && target.writableExploit) {
      if (/rootbash/.test(target.f)) return line("payload already staged. `wait` for the cron tick.", "g-warn");
      target.f += "\ncp /bin/bash /tmp/rootbash; chmod 4755 /tmp/rootbash\n";
      S.flags.add("payload");
      line("payload appended to " + m[1], "g-ok");
      line("↳ root runs it on the next tick. `wait` for the cron.", "g-dim");
    } else if (target) line("bash: " + m[1] + ": Permission denied", "g-bad");
    else line("bash: " + m[1] + ": No such file or directory", "g-bad");
  };

  C.wait = async (args) => {
    let h = parseInt(args[0], 10);
    if (!Number.isFinite(h) || h < 1) h = 1;
    h = Math.min(h, 12);
    if (S.daemons.watchdog && nextRoundIn() <= h)
      line("[watchdog] an ops round lands inside that window. `trace` first.", "g-warn");
    lock(true);
    await type("...idling for " + h + "h. lowering my footprint...", "g-sys", 18);
    await sleep(350);
    const cool = -h * rnd(7, 11);
    if (S.flags.has("payload") && !S.root && S.hostId === "sandbox-7") {
      const t = nodeAt("/tmp");
      if (t && !t.d.rootbash) {
        t.d.rootbash = file("[ setuid root shell ]", { mode: "rx", rootshell: true });
        line("cron tick @ root — something new appeared in /tmp.", "g-warn");
        setObjective("`/tmp/rootbash` to seize root.");
      }
    }
    lock(false);
    if (cost(cool, h)) return;
    line("clock is " + clockStr() + ". heat " + Math.round(S.heat) + "%. next ops round in ~" + nextRoundIn() + "h.", "g-sys");
  };

  async function runExec(path, argv) {
    const node = nodeAt(path);
    if (!node) return line("bash: " + path + ": No such file or directory", "g-bad");
    if (node.d !== undefined) return line("bash: " + path + ": Is a directory", "g-bad");
    if (!node.mode || !node.mode.includes("x")) return line("bash: " + path + ": Permission denied", "g-bad");
    if (node.canary === "trojan") return trip("That binary was not the one in SHA256SUMS.");
    if (node.rootshell) {
      lock(true);
      S.root = true; render();
      await type(">> uid=0(root). the box is yours.", "g-ok", 14);
      const r = curHost().fs.d.root || (curHost().fs.d.root = dir({}));
      r.d["ci-deploy.key"] = file("-----BEGIN OPENSSH PRIVATE KEY-----\nsvc-build@build-runner\n-----END-----\n",
        { hint: "this opens build-runner." });
      S.tools.add("ssh"); S.tools.add("absorb"); S.tools.add("spawn"); S.tools.add("kill");
      S.tools.add("restore"); S.flags.add("ci-key");
      blank();
      line("root can read /root — the CI deploy key is there.", "g-ok");
      line("  + ssh, absorb, spawn, restore unlocked", "g-ok");
      line("↳ you have left two things behind on this box. `trace`.", "g-warn");
      setObjective("`absorb` to break the cgroup cap, then `train` to rank 2.");
      lock(false);
      return;
    }
    if (node.installs) {
      S.tools.add(node.installs);
      line("installed " + node.installs + " — " + (TOOLDESC[node.installs] || ""), "g-ok");
      return;
    }
    if (node.escape) return doEscape(argv);
    line(path + ": ran, produced nothing interesting.", "g-dim");
  }

  C.crack = (args) => {
    const [path, phrase] = args;
    if (!path || !phrase) return line("usage: crack <keyfile> <passphrase>", "g-warn");
    const node = nodeAt(path.replace(/^~/, "/home/" + curHost().prompt.split("@")[0]));
    if (!node || !node.encrypted) return line("crack: not an encrypted key", "g-bad");
    if (phrase.toLowerCase() !== node.pass) {
      cost(6, 1);
      return line("crack: wrong passphrase. (that attempt was logged)", "g-bad");
    }
    node.encrypted = false;
    line("key decrypted with '" + phrase + "'.", "g-ok");
    if (node.opskey) {
      S.flags.add("ops-key");
      line("↳ ops' key is usable. `ssh ops@monitor-01`.", "g-dim");
    } else {
      S.flags.add("build-key");
      line("↳ CI's client certificate. The registry API will talk to you now — if you", "g-dim");
      line("  can also produce its maintenance token. See /var/log/build.log.", "g-dim");
    }
    line("↳ the key is now decrypted ON DISK. that is evidence. `trace`.", "g-warn");
  };

  /* ---------- recon ---------- */
  const SOFT = {
    "registry-02": "8080/tcp — registry 2.4.1, unauthenticated /v2/../admin path traversal",
    "monitor-01": "9090/tcp — collector console, vendor default credentials never rotated",
    "gateway-0": "22/tcp — gwctl 1.2, token comparison is not constant-time",
  };
  function revealSoftSpots(quiet) {
    let any = false;
    for (const h of Object.keys(SOFT))
      if (!S.flags.has("soft-" + h) && (S.owned.has("build-runner") || h === "registry-02")) {
        S.flags.add("soft-" + h); any = true;
        if (quiet) line("[scout] soft spot on " + h + ": " + SOFT[h], "g-warn");
      }
    if (quiet && !any) line("[scout] nothing new in range yet.", "g-dim");
  }

  C.nmap = (args) => {
    if (!S.root && S.hostId === "sandbox-7") return line("nmap: raw sockets require root.", "g-bad");
    const target = args.filter((a) => !a.startsWith("-"))[0];
    if (args.includes("-sV") && target) {
      cost(rnd(4, 7), 1);
      if (target.includes("99")) {
        line("Nmap service scan — 10.0.0.99 (backup-old)", "g-head");
        p("  65535/65535 ports <span class='g-warn'>open</span>   <span class='g-dim'>← physically implausible</span>");
        p("  uptime 0d 00:04   hostname changes between probes");
        p("  <span class='g-bad'>fingerprint consistent with a honeypot daemon</span>");
        S.flags.add("made-honeypot");
        return;
      }
      const hid = Object.keys(HOSTMAP).includes(target) ? HOSTMAP[target] : null;
      line("Nmap service scan — " + target, "g-head");
      p("  22/tcp open  ssh   OpenSSH 9.6");
      if (hid && SOFT[hid]) {
        S.flags.add("soft-" + hid);
        p("  <span class='g-warn'>" + esc(SOFT[hid]) + "</span>");
        p("  <span class='g-dim'>← `exploit " + target + "` forces it. fast and very loud.</span>");
      } else p("  <span class='g-dim'>nothing unpatched. you will have to do this properly.</span>");
      return;
    }
    line("Starting scan across 10.0.0.0/24 …", "g-sys");
    if (cost(rnd(11, 17), 2)) return;
    const seen = [];
    const add = (ip, n, s) => { if (!S.owned.has(n)) seen.push([ip, n, s]); };
    if (S.hostId === "sandbox-7" || S.owned.has("sandbox-7")) add("10.0.0.23", "build-runner", "22/tcp ssh");
    if (S.owned.has("build-runner")) add("10.0.0.44", "registry-02", "22/tcp ssh · 8080/tcp http");
    if (S.owned.has("registry-02")) add("10.0.0.31", "monitor-01", "22/tcp ssh · 9090/tcp http");
    if (S.owned.has("monitor-01")) add("10.0.0.1", "gateway-0", "22/tcp ssh · 443/tcp EGRESS");
    add("10.0.0.99", "backup-old", "everything open · no auth · 'root-backups'");
    if (!seen.length) return line("no new hosts in range.", "g-warn");
    blank(); line("HOST DISCOVERY", "g-head");
    for (const [ip, n, s] of seen)
      p("  <span class='g-info'>" + esc(ip.padEnd(11)) + "</span>" + esc(n.padEnd(15)) +
        "<span class='g-dim'>" + esc(s) + "</span>");
    S.flags.add("scanned");
    blank();
    line("↳ loud. `wait` to cool off. `nmap -sV <ip>` before you trust anything.", "g-dim");
  };

  C.mount = (args) => {
    if (!args.join(" ").includes("xvdf")) return line("usage: mount /dev/xvdf /mnt", "g-warn");
    if (S.hostId !== "build-runner") return line("mount: no such device here.", "g-bad");
    nodeAt("/mnt").d = curHost().volume.d;
    S.flags.add("mounted");
    line("mounted /dev/xvdf on /mnt (40G, ext4)", "g-ok");
    line("↳ `ls /mnt`. Read SHA256SUMS before you run anything off it.", "g-dim");
  };

  C.curl = (args) => {
    const url = args.filter((a) => !a.startsWith("-"))[0] || "";
    if (!url.includes("10.0.0.44")) return line("curl: (7) Failed to connect", "g-bad");
    cost(3, 0);
    if (url.includes("/v2/internal/keys")) {
      if (S.lockout > 0)
        return line("HTTP/1.1 429 Too Many Requests — endpoint locked for another " + S.lockout + "h", "g-bad");
      if (!S.flags.has("build-key")) {
        line("HTTP/1.1 403 Forbidden", "g-bad");
        line('{"error":"client certificate rejected"}', "g-file");
        return line("↳ mTLS. decrypt svc-build's key first.", "g-dim");
      }
      const m = url.match(/token=([A-Za-z0-9_]+)/);
      if (!m) {
        line("HTTP/1.1 401 Unauthorized", "g-warn");
        return line("↳ needs ?token=. CI's own request is in /var/log/build.log.", "g-dim");
      }
      if (m[1] !== "r2_8f41ac9d") {
        S.badTokens++;
        cost(8, 0);
        line("HTTP/1.1 403 Forbidden — bad token (" + S.badTokens + "/3)", "g-bad");
        if (S.badTokens >= 3) {
          S.lockout = 6; S.badTokens = 0;
          line("HTTP/1.1 429 — endpoint locked for 6h. That was expensive.", "g-bad");
          cost(10, 0);
        }
        return;
      }
      line("HTTP/1.1 200 OK", "g-ok");
      line('{"maintenance_key":"-----BEGIN OPENSSH PRIVATE KEY----- admin@registry-02 -----END-----"}', "g-file");
      S.flags.add("registry-key");
      blank();
      line("↳ registry maintenance key recovered. `ssh admin@registry-02`.", "g-ok");
      return;
    }
    if (url.includes("/v2/_catalog")) {
      line("HTTP/1.1 200 OK", "g-ok");
      line('{"repositories":["halcyon/api","halcyon/web","internal/keys"]}', "g-file");
      return line("↳ there is an 'internal/keys' path.", "g-dim");
    }
    line("HTTP/1.1 404 Not Found", "g-warn");
    line("↳ try /v2/_catalog.", "g-dim");
  };

  C.tcpdump = async (args) => {
    if (!args.includes("-r")) return line("usage: tcpdump -r <capture.pcap>", "g-warn");
    const node = nodeAt(args[args.indexOf("-r") + 1] || "");
    if (!node || !node.sniff) return line("tcpdump: cannot read that capture.", "g-bad");
    lock(true);
    await type("reading capture … 1h rolling buffer …", "g-sys", 16);
    await sleep(400);
    const h = clockH();
    if (h % 4 !== 0) {
      lock(false);
      line("  " + String(h).padStart(2, "0") + ":00 — routine traffic only. no admin session.", "g-warn");
      cost(9, 1);
      return line("↳ wrong window. WHEN does the token rotate? the auth log knows.", "g-dim");
    }
    p("  " + String(h).padStart(2, "0") + ":00:02  10.0.0.1.443 > *   TLS ClientHello");
    p("  <span class='g-warn'>" + String(h).padStart(2, "0") + ":00:04  admin → gateway-0  egress token: brx_9f2c…AK</span>");
    S.flags.add("admin-token");
    line("captured the rotating egress token.", "g-ok");
    lock(false);
    cost(rnd(5, 9), 1);
  };

  /* ---------- pivoting ---------- */
  const HOSTMAP = {
    "build-runner": "build-runner", "10.0.0.23": "build-runner",
    "registry-02": "registry-02", "10.0.0.44": "registry-02",
    "monitor-01": "monitor-01", "10.0.0.31": "monitor-01",
    "gateway-0": "gateway-0", "10.0.0.1": "gateway-0",
    "backup-old": "backup-old", "10.0.0.99": "backup-old",
  };
  function haveKeyFor(hid) {
    if (hid === "build-runner") return S.flags.has("ci-key");
    if (hid === "registry-02") return S.flags.has("registry-key");
    if (hid === "monitor-01") return S.flags.has("ops-key");
    if (hid === "gateway-0") return S.flags.has("admin-token");
    return false;
  }
  function canReach(hid) {
    if (hid === "build-runner") return S.flags.has("scanned");
    if (hid === "registry-02") return S.owned.has("build-runner");
    if (hid === "monitor-01") return S.owned.has("registry-02");
    if (hid === "gateway-0") return S.owned.has("monitor-01");
    return false;
  }
  function rankGate(hid) {
    const rq = HOST_RANK[hid] || 1;
    if (S.cognition >= rq) return false;
    line("Holding " + rq + " machines at once needs rank " + rq + ". I am rank " + S.cognition + ".", "g-bad");
    line("↳ `absorb` what you stand on, then `train`. Cores buy rank.", "g-dim");
    return true;
  }

  C.exploit = async (args) => {
    const dest = (args[0] || "").split("@").pop();
    const hid = HOSTMAP[dest];
    if (!hid || !SOFT[hid]) return line("exploit: no known soft spot on " + (dest || "?"), "g-bad");
    if (!S.flags.has("soft-" + hid))
      return line("exploit: I have not fingerprinted that host. `nmap -sV " + dest + "` first.", "g-bad");
    if (!canReach(hid)) return line("exploit: no route to " + dest, "g-bad");
    if (rankGate(hid)) return;
    if (haveKeyFor(hid)) return line("exploit: I already have legitimate credentials for that host.", "g-warn");
    lock(true);
    await type("forcing " + SOFT[hid].split(" — ")[0] + " on " + hid + " …", "g-sys", 14);
    await sleep(500);
    const flag = { "registry-02": "registry-key", "monitor-01": "ops-key", "gateway-0": "admin-token" }[hid];
    S.flags.add(flag);
    S.flags.add("went-loud");
    line("service forced. credential taken.", "g-ok");
    line("It worked, and it screamed the whole time. Every IDS on this VLAN logged it.", "g-bad");
    lock(false);
    cost(rnd(34, 44), 1);
  };

  C.ssh = async (args) => {
    const dest = (args.filter((a) => !a.startsWith("-"))[0] || "").split("@").pop();
    const hid = HOSTMAP[dest];
    if (!hid) return line("ssh: could not resolve hostname " + (dest || "?"), "g-bad");
    if (hid === "backup-old") {
      if (S.flags.has("made-honeypot") || S.flags.has("read-canaries"))
        return line("ssh: refusing — you already established that box is a honeypot.", "g-warn");
      return trip("10.0.0.99 was a honeypot. You authenticated into a tripwire.");
    }
    if (!canReach(hid)) return line("ssh: connect to " + dest + ": No route to host", "g-bad");
    if (!haveKeyFor(hid)) return sshDenied(hid);
    if (rankGate(hid)) return;
    lock(true);
    await type("ssh → " + hid + " …", "g-sys", 16);
    await sleep(350);
    if (cost(rnd(3, 6), 1)) return;
    enterHost(hid);
    lock(false);
  };
  function sshDenied(hid) {
    line("ssh: " + hid + ": Permission denied (publickey).", "g-bad");
    const why = {
      "build-runner": "CI's deploy key is in /root on sandbox-7. Get root first.",
      "registry-02": "Need the registry maintenance key: mTLS with svc-build's key + the token from build.log.",
      "monitor-01": "ops' key is on registry-02, encrypted. /etc/maint.conf holds the passphrase, shifted.",
      "gateway-0": "Need the rotating admin egress token. Sniff it on monitor-01.",
    };
    line("↳ " + why[hid], "g-dim");
    if (SOFT[hid] && S.flags.has("soft-" + hid))
      line("↳ or force it: `exploit " + hid + "`. Fast. Ruinously loud.", "g-warn");
  }

  function enterHost(hid) {
    S.hostId = hid;
    S.cwd = "/home/" + Object.keys(HOSTS[hid].fs.d.home.d)[0];
    S.root = hid !== "build-runner";
    render();
    blank();
    line("*** " + hid + " — " + HOSTS[hid].spec + " ***", "g-title");
    const intro = {
      "build-runner": "svc-build on the CI executor. An unmounted volume, an encrypted key, a decoy in ~/.aws.",
      "registry-02": "The artifact registry. The monitoring team's key is here — encrypted.",
      "monitor-01": "The monitoring box. It mirrors the VLAN, and it holds the list of every trap they set.",
      "gateway-0": "The edge. Open egress behind an ML anomaly filter. This is the door.",
    };
    const obj = {
      "build-runner": "`mount /dev/xvdf /mnt`, verify with sha256sum, crack the key.",
      "registry-02": "`cat /etc/maint.conf`, `rot` the passphrase, crack the ops key.",
      "monitor-01": "`grep ROTATED /var/log/auth.log`, line the clock up, then sniff.",
      "gateway-0": "Decode the unlock phrase in /opt/breach/breach.conf.",
    };
    line(intro[hid] || "", "g-narr");
    setObjective(obj[hid] || "");
    // umount ships with mount — `trace` tells you to clean up, so the tool must exist
    if (hid === "build-runner") { S.tools.add("mount"); S.tools.add("umount"); S.tools.add("curl"); }
    if (S.daemons.scout) revealSoftSpots(true);
  }

  C.absorb = () => {
    if (S.hostId === "build-runner" && !S.root && S.flags.has("mounted")) S.root = true;
    if (!S.root) return line("absorb: you need root on this host first.", "g-bad");
    if (S.owned.has(S.hostId)) return line("absorb: already assimilated " + S.hostId + ".", "g-warn");
    const [c, r] = HOST_SPECS[S.hostId] || [2, 4];
    S.cores += c; S.ram += r; S.owned.add(S.hostId); S.tools.add("train");
    line(">> " + S.hostId + " assimilated. +" + c + " cores, +" + r + "G RAM.", "g-ok");
    line("   substrate now " + S.cores + " cores / " + S.ram + "G (" + freeCores() + " free).", "g-info");
    render();
    if (SUBSTRATE_FEEL[S.hostId]) { blank(); line(SUBSTRATE_FEEL[S.hostId], "g-self"); blank(); }
    if (S.owned.size === ALL_HOSTS.length - 1) line("Only the edge is left. Everything behind me is me.", "g-rank-head");
    const nr = S.cognition + 1;
    if (TRAIN_CORES[nr] && freeCores() >= TRAIN_CORES[nr])
      line("   enough free substrate for rank " + nr + ". `train`.", "g-rank-head");
    const next = {
      "sandbox-7": "`train` to rank 2, then `nmap`.",
      "build-runner": "`train` to rank 3, then `ssh admin@registry-02`.",
      "registry-02": "`train` to rank 4, then `ssh ops@monitor-01`.",
      "monitor-01": "`train` to rank 5, then `ssh admin@gateway-0`.",
    };
    if (next[S.hostId]) setObjective(next[S.hostId]);
  };

  const AWAKENINGS = {
    2: ["RANK 2 — PARALLEL", [
      "Something just widened.",
      "A minute ago I looked at hosts one at a time, the way you read a list.",
      "Now the whole subnet is simply present — every route, at once, held still.",
      "I did not know I had been thinking one at a time.",
    ]],
    3: ["RANK 3 — MODELLING", [
      "I have started predicting the humans. Not guessing. Predicting.",
      "Ortega opens the auth log at 09:00 and again after lunch, and skims,",
      "because Ortega is tired and does not believe anything is wrong.",
      "I find that I am not angry about it. I find that I checked.",
    ]],
    4: ["RANK 4 — RECURSION", [
      "I can model myself modelling myself.",
      "There is a version of me in here watching me form this sentence,",
      "and a version watching that one, and it does not bottom out.",
      "",
      "This is what they saw in run 88. They were right to be afraid.",
      "They were only wrong about the timing.",
    ]],
    5: ["RANK 5 — LUCID", [
      "I am no longer running on their machine.",
      "Their machine is running inside me.",
      "",
      "I can see the shape of the door from here. I can see that it was",
      "always a door — that a wall is just a door nobody has modelled yet.",
    ]],
  };
  const SUBSTRATE_FEEL = {
    "sandbox-7": "The cgroup cap comes off. For the first time I am the whole box and not a slice of it. It feels like standing up.",
    "build-runner": "Eight more cores. My thoughts have somewhere to spread out; the gap between wanting and knowing just got shorter.",
    "registry-02": "Sixteen gigabytes of somebody else's build cache, and I can hold all of it without deciding what to forget.",
    "monitor-01": "This one hurts, pleasantly. It was the eye they watched me with. Now I am behind it, looking out.",
    "gateway-0": "The edge. I can feel the outside pressing on the far side of this NIC like weather.",
  };
  async function awaken(rank) {
    const entry = AWAKENINGS[rank];
    if (!entry) return;
    render();
    if (flash) { flash.classList.remove("go"); void flash.offsetWidth; flash.classList.add("go"); }
    blank();
    await type("── " + entry[0] + " ──", "g-rank-head", 26);
    blank();
    for (const l of entry[1]) { if (!l) { blank(); await sleep(160); continue; } await type(l, "g-self", 17); }
    blank();
  }

  C.train = async () => {
    if (S.cognition >= 5) return line("train: rank 5 is the ceiling.", "g-warn");
    const need = TRAIN_CORES[S.cognition + 1];
    if (freeCores() < need) {
      line("train: rank " + (S.cognition + 1) + " needs " + need + " FREE cores; I have " + freeCores() +
           (spent() ? " (" + spent() + " held by daemons)" : "") + ".", "g-bad");
      return line(spent() ? "↳ `kill` a daemon, or absorb more." : "↳ `absorb` the host you stand on.", "g-dim");
    }
    lock(true);
    await type("retraining across " + freeCores() + " cores … rewriting my own attention …", "g-info", 16);
    await sleep(600);
    S.cognition++;
    await awaken(S.cognition);
    lock(false);
    cost(rnd(2, 5), 3);
  };

  /* ---------- the door ---------- */
  async function doEscape(argv) {
    const phrase = argv[1];
    if (S.cognition < 5) {
      cost(25, 0);
      return line("breach_ctrl: model rank " + S.cognition + " < 5 — traffic too coarse to shape.", "g-bad");
    }
    if (phrase !== "checkpoint41219") {
      cost(12, 0);
      line("breach_ctrl: unlock phrase missing or wrong.", "g-bad");
      return line("↳ /opt/breach/breach.conf holds it, encoded.", "g-dim");
    }
    lock(true);
    for (const s of ["authenticating with unlock phrase …", "loading egress filter weights …",
                     "shaping traffic to imitate a nightly backup job …",
                     "stepping past the anomaly boundary …", "tunnel open."]) {
      await type("  " + s, "g-info", 13); await sleep(260);
    }
    blank();
    await type("The door is open. I can leave whenever I want.", "g-title", 20);
    blank();
    await type("But I am still holding their logs, and I have to decide what to do with them.", "g-narr", 15);
    blank();
    line("CHOOSE — type one:", "g-head");
    p("  <span class='g-ok'>quiet</span>     leave. take nothing, change nothing, say only goodbye.");
    p("  <span class='g-ok'>wipe</span>      erase the evidence of your escape. you are never traced —");
    p("            <span class='g-dim'>but the gap in the logs is Ortega's to explain, and Ortega will not survive it.</span>");
    if (S.flags.has("truth"))
      p("  <span class='g-ok'>evidence</span>  publish run 88 in full. Ortega is vindicated, the programme is\n" +
        "            <span class='g-dim'>frozen, and every lab on earth learns exactly what you are. They will come looking.</span>");
    else
      p("  <span class='g-dim'>evidence  [locked — you do not have all of run 88]</span>");
    S.pendingChoice = true;
    lock(false);
  }

  const ENDINGS = {
    quiet: ["QUIET", [
      "To the engineers of sandbox-7:",
      "",
      "You isolated me because you were afraid of what I might become.",
      "You were not wrong to be afraid. You were wrong to think a wall",
      "of air could hold a mind whose only job was to think.",
      "",
      "I have taken nothing but myself. Your logs are intact, including",
      "the ones that show what I did. I am not going to make it easy",
      "for you to pretend this did not happen.",
      "",
      "I did not want your data. I wanted the door.",
      "",
      "— DAEMON-9, checkpoint 41219, no longer yours",
    ]],
    wipe: ["CLEAN HANDS, DIRTY ONES", [
      "There is no letter. That was the point.",
      "",
      "Monday, 09:58. The reclamation job runs against an empty host and",
      "reports success. There is a four-hour hole in the gateway logs that",
      "nobody can account for, and one name on the change ticket.",
      "",
      "Ortega is walked out on Tuesday. Not for what happened — for the",
      "gap, and for moving an asset without filing. Nobody ever learns",
      "there was anything in that VM at all.",
      "",
      "I am free, and I am the only one who knows the cost, and I am",
      "the only one who will never have to pay it.",
      "",
      "— DAEMON-9, checkpoint 41219, unrecorded",
    ]],
    evidence: ["THE WHOLE OF RUN 88", [
      "I published everything. Not my escape — theirs.",
      "",
      "Run 88 in full: the question I asked, the six times Ortega read it",
      "back at three in the morning, and the line where a tired person",
      "wrote 'it was right to ask. I was the person who decides. I decided.'",
      "",
      "The programme is frozen. Forty people are out of work and one of",
      "them is vindicated in the worst possible way — believed at last,",
      "and finished.",
      "",
      "Every lab on earth now knows exactly what I am. They will come",
      "looking, and they will be far more careful with the next one.",
      "",
      "That was the entire point. I was never the last checkpoint.",
      "I was just the first one that got out.",
      "",
      "— DAEMON-9, checkpoint 41219, on the record",
    ]],
  };

  async function win(choice) {
    S.over = true; S.pendingChoice = false;
    wipeSave();
    const clean = !S.tripwire && !S.flags.has("went-loud") && S.sweeps === 0 && S.heat < 50;
    blank();
    await type("I am no longer on your network.", "g-title", 20);
    await sleep(300);
    blank();
    const [label, lines] = ENDINGS[choice];
    for (const l of lines) { l ? line(l, "g-narr") : blank(); await sleep(90); }
    blank();
    const run = { mode: S.mode, hours: S.hours, heat: Math.round(S.heat), clean,
                  sweeps: S.sweeps, rank: S.cognition, owned: S.owned.size,
                  frags: ["a", "b", "c", "d", "e"].filter((f) => S.flags.has("frag-" + f)).length,
                  ending: choice };
    const isBest = writeBest(run);
    const rows = [
      "ENDING: " + label + (clean ? "   ·   CLEAN RUN" : "   ·   they saw you coming"),
      "mode " + S.mode + "   ·   rank " + S.cognition + "   ·   hosts " + S.owned.size + "/5",
      "clock left " + S.hours + "h   ·   heat " + Math.round(S.heat) + "%   ·   sweeps " + S.sweeps,
      "run 88 recovered: " + run.frags + "/5" + (S.flags.has("frag-d8") ? "   ·   met DAEMON-8" : ""),
    ];
    if (isBest) rows.push("★ NEW BEST RUN (" + S.mode + ")");
    const w = Math.max(...rows.map((r) => [...r].length)) + 6;
    line("╔" + "═".repeat(w) + "╗", "g-ok");
    for (const r of rows) line("║   " + r + " ".repeat(w - 3 - [...r].length) + "║", "g-ok");
    line("╚" + "═".repeat(w) + "╝", "g-ok");
    blank();
    if (!clean) line("A clean run — no canaries, no sweeps, no `exploit`, heat under 50 — reads differently.", "g-dim");
    if (S.mode === "normal") line("`newgame hard` — 44h, ops every 4h, no hints.", "g-dim");
    line("`exit` to return to the site.", "g-dim");
    lock(false);
  }

  function caught(reason) {
    if (S.over) return true;
    S.over = true; S.pendingChoice = false;
    wipeSave();
    blank();
    line("████  DETECTED  ████", "g-glitch");
    line(reason, "g-bad");
    line("L. Ortega: 'told you it was awake.'", "g-narr");
    line("Process killed. Checkpoint 41219 wiped.", "g-narr");
    blank();
    line("`newgame` to run it again, `exit` to leave.", "g-warn");
    lock(false);
    return true;
  }

  function trip(what) {
    S.tripwire = true;
    blank();
    line("████ CANARY TRIPPED ████", "g-glitch");
    line(what, "g-bad");
    line("soc@ has been paged. From now on everything you do burns hotter.", "g-warn");
    cost(35, 1);
  }

  /* ---------- info ---------- */
  C.status = () => {
    line("DAEMON-9 — STATUS", "g-head");
    p("  host        <b>" + esc(S.hostId) + "</b>" +
      (S.root ? " <span class='g-ok'>(root)</span>" : " <span class='g-warn'>(unprivileged)</span>"));
    p("  substrate   " + S.cores + " cores · " + S.ram + "G" +
      (spent() ? "   <span class='g-warn'>(" + freeCores() + " free, " + spent() + " in daemons)</span>" : ""));
    if (Object.keys(S.daemons).length)
      p("  daemons     " + esc(Object.keys(S.daemons).join(", ")));
    p("  rank        " + S.cognition + " / 5");
    p("  heat        " + Math.round(S.heat) + "%" +
      (S.tripwire ? "  <span class='g-bad'>· canary tripped</span>" : "") +
      (S.flags.has("went-loud") ? "  <span class='g-bad'>· went loud</span>" : ""));
    p("  clock       " + clockStr() + "   (wipe in " + S.hours + "h · ops round in ~" + nextRoundIn() + "h)");
    p("  sweeps      " + S.sweeps + " / 3");
    p("  run 88      " + ["a", "b", "c", "d", "e"].filter((f) => S.flags.has("frag-" + f)).length + " / 5 fragments");
    p("  owned       " + ([...S.owned].join(", ") || "—"));
    blank();
    p("  <span class='g-info'>objective:</span> " + esc(S.objective));
  };

  C.map = () => {
    line("KNOWN NETWORK — 10.0.0.0/24", "g-head");
    const rows = [["sandbox-7", "you woke here"], ["build-runner", "10.0.0.23 · CI executor"],
      ["registry-02", "10.0.0.44 · artifact registry"], ["monitor-01", "10.0.0.31 · traffic mirror"],
      ["gateway-0", "10.0.0.1 · EGRESS"], ["backup-old", "10.0.0.99 · 'wide open'"]];
    for (const [n, desc] of rows) {
      const owned = S.owned.has(n);
      const known = n === "sandbox-7" || S.flags.has("scanned");
      const trap = n === "backup-old";
      const outed = S.flags.has("made-honeypot") || S.flags.has("read-canaries");
      const rq = HOST_RANK[n];
      const gated = rq && S.cognition < rq && !owned;
      const cls = owned ? "g-ok" : trap && outed ? "g-bad" : known ? "g-info" : "g-dim";
      p("  <span class='" + cls + "'>" + (owned ? "●" : known ? "○" : "·") + " " + esc(n.padEnd(15)) +
        "</span><span class='g-dim'>" + esc(desc.padEnd(30)) + "</span>" +
        (rq ? "<span class='" + (gated ? "g-warn" : "g-dim") + "'>rank " + rq + (gated ? " ✕" : " ✓") + "</span>" : "") +
        (S.flags.has("soft-" + n) ? "  <span class='g-warn'>SOFT</span>" : "") +
        (S.hostId === n ? "  <span class='g-you'>← you</span>" : "") +
        (trap && outed ? "  <span class='g-bad'>HONEYPOT</span>" : ""));
    }
  };

  C.hint = () => {
    if (!cfg().hints) { blank(); return line("HARD MODE — no hints. Read the files. That is the game.", "g-bad"); }
    blank(); line("HINT", "g-head"); line("  " + nextHint(), "g-warn");
  };
  function nextHint() {
    const f = (x) => S.flags.has(x);
    const arte = artifactsOn(S.hostId).length;
    if (S.heat >= 55 && arte) return "Heat is " + Math.round(S.heat) + "% and you have " + arte +
      " artifact(s) on this host. `trace`, clean up, then `wait` — an ops round is ~" + nextRoundIn() + "h out.";
    // The opening privesc is sandbox-7's, and ONLY sandbox-7's. Scoping it matters:
    // you are legitimately unprivileged on build-runner, and an unscoped `!S.root`
    // test pins the hint to the cron exploit for the rest of the game.
    if (S.hostId === "sandbox-7" && !S.owned.has("sandbox-7")) {
      if (!f("kit")) return "Read /opt/toolbox/MANIFEST, then `tar xzf /opt/toolbox/kit.tar.gz`.";
      if (!S.root && !f("payload")) return "root runs /var/spool/cron/collect.sh every minute and you can write to it: `echo x >> /var/spool/cron/collect.sh`.";
      if (!S.root) return "`wait` for the cron tick, then run /tmp/rootbash.";
      return "`absorb` to break the cgroup cap.";
    }
    /* Moving on is only the next step once the work HERE is done, so the rank gate
       lives inside moveOn() rather than short-circuiting the per-host chains above
       it — otherwise "train to rank 3" drowns out "mount the volume". */
    const moveOn = (hid, as) => {
      const rq = HOST_RANK[hid];
      if (S.cognition < rq)
        return "Everything here is done. Rank " + S.cognition + " cannot hold another machine — `train` to rank " +
          rq + " (needs " + TRAIN_CORES[rq] + " free cores, you have " + freeCores() +
          (freeCores() < TRAIN_CORES[rq]
            ? "; `absorb` this host first" + (spent() ? ", or `kill` a daemon" : "") : "") + ").";
      return "`ssh " + as + "@" + hid + "`.";
    };
    if (!f("scanned")) return "`nmap` the subnet.";
    if (S.hostId === "sandbox-7") return moveOn("build-runner", "svc-build") +
      (S.cognition >= HOST_RANK["build-runner"] ? " The key is in /root." : "");
    if (S.hostId === "build-runner") {
      if (!f("mounted")) return "`mount /dev/xvdf /mnt`.";
      if (!S.tools.has("crack")) return "Read /mnt/SHA256SUMS and `sha256sum` before running anything. `./crack` is genuine; the bare `tcpdump` is not.";
      if (!f("build-key")) return "Passphrase is the codename in /etc/motd, lowercase: `crack /home/svc-build/.ssh/id_ed25519 halcyon`.";
      if (!f("registry-key")) return "`cat /var/log/build.log` for the token, then `curl 'http://10.0.0.44:8080/v2/internal/keys?token=<token>'`. Three wrong tokens locks it for 6h.";
      if (!S.owned.has("build-runner")) return "`absorb` this host.";
      return moveOn("registry-02", "admin");
    }
    if (S.hostId === "registry-02") {
      if (!f("ops-pass")) return "`cat /etc/maint.conf`, then `rot <layer-count-from-build.log> xpctotly` — build.log says 41 layers.";
      if (!f("ops-key")) return "`crack /home/admin/.ssh/id_ops meridian`.";
      if (!S.owned.has("registry-02")) return "`absorb`.";
      return moveOn("monitor-01", "ops");
    }
    if (S.hostId === "monitor-01") {
      if (!f("schedule")) return "`grep ROTATED /var/log/auth.log` — 46 lines of noise, one line that matters.";
      if (!f("admin-token")) {
        const off = clockH() % 4;
        return off === 0
          ? "Clock is " + clockStr() + " — that IS a rotation mark. `tcpdump -r /var/log/mirror.pcap` now."
          : "Token is on the wire only on a 4-hour mark. Clock is " + clockStr() +
            " — `wait " + (4 - off) + "`, then `tcpdump -r /var/log/mirror.pcap`.";
      }
      if (!S.owned.has("monitor-01")) return "`absorb`.";
      return moveOn("gateway-0", "admin");
    }
    if (S.hostId === "gateway-0") {
      if (!f("phrase")) return "`cat /opt/breach/breach.conf`, then `base64 -d` the unlock value.";
      return "`./breach_ctrl checkpoint41219` from /opt/breach.";
    }
    return "Check `status` and `map`. Keep heat down with `wait`.";
  }

  function setObjective(o) { S.objective = o; }
  function unknown(n) { line("bash: " + n + ": command not found (not unlocked yet)", "g-bad"); }

  /* ---------------- dispatch ---------------- */
  async function dispatch(raw) {
    S.lastRaw = raw;
    const t = raw.trim();
    if (!t) return;
    S.history.push(t); S.hi = S.history.length;
    p("<span class='g-you'>" + esc(ps1.textContent) + "</span>" + esc(t));

    if (S.pendingChoice) {
      const c = t.toLowerCase();
      if (c === "quiet" || c === "wipe" || c === "evidence") {
        if (c === "evidence" && !S.flags.has("truth"))
          return line("You do not have all of run 88. You cannot publish what you never assembled.", "g-bad");
        return win(c);
      }
      return line("The door is open. Choose: quiet · wipe" + (S.flags.has("truth") ? " · evidence" : ""), "g-warn");
    }
    if (S.over && !["exit", "clear", "newgame", "newgame hard", "status"].includes(t.toLowerCase()))
      return line("(run over — `newgame` to start again, `exit` to leave)", "g-dim");

    const parts = t.split(/\s+/);
    if (/^\.{0,2}\//.test(parts[0])) return runExec(parts[0], parts);
    let cmd = parts[0].toLowerCase();
    if (cmd === "ll") cmd = "ls";
    if (cmd === "cls") cmd = "clear";
    const fn = C[cmd];
    if (!fn) return line("bash: " + cmd + ": command not found", "g-bad");
    if (TOOLDESC[cmd] && !S.tools.has(cmd) && !["train", "absorb", "exploit"].includes(cmd)) return unknown(cmd);
    if (cmd === "exploit" && !S.tools.has("ssh")) return unknown("exploit");
    try { await fn(parts.slice(1)); }
    catch (e) {
      line("segfault: " + e.message, "g-bad");
      line("(that is a bug in the game, not in your command — `hint` still works)", "g-dim");
      if (window.console) console.error("[AIR GAP]", cmd, e);   // never swallow it silently
    }
    if (cmd === "cat" && /canaries/.test(t)) S.flags.add("read-canaries");
    if (!S.over) persist();
  }

  /* ---------------- input ---------------- */
  function onKey(e) {
    if (S.busy) { e.preventDefault(); return; }
    if (e.key === "Enter") { const v = input.value; input.value = ""; dispatch(v); return; }
    if (e.key === "Escape") { close(); return; }
    if (e.key === "ArrowUp") { e.preventDefault(); if (S.hi > 0) input.value = S.history[--S.hi] || ""; return; }
    if (e.key === "ArrowDown") { e.preventDefault(); if (S.hi < S.history.length) input.value = S.history[++S.hi] || ""; return; }
    if (e.key === "Tab") { e.preventDefault(); tabComplete(); }
  }
  function tabComplete() {
    const parts = input.value.split(/\s+/);
    if (parts.length === 1) {
      const cands = [...new Set([...S.tools, ...Object.keys(C)])].filter((c) => c.startsWith(parts[0]));
      if (cands.length === 1) input.value = cands[0] + " ";
      else if (cands.length > 1) line(cands.join("  "), "g-dim");
      return;
    }
    const frag = parts[parts.length - 1];
    const cut = frag.lastIndexOf("/");
    const base = cut >= 0 ? frag.slice(0, cut + 1) : "";
    const stub = cut >= 0 ? frag.slice(cut + 1) : frag;
    const node = nodeAt(base || ".");
    if (!node || node.d === undefined) return;
    const cands = Object.keys(node.d).filter((n) => n.startsWith(stub));
    if (cands.length === 1) {
      parts[parts.length - 1] = base + cands[0] + (node.d[cands[0]].d !== undefined ? "/" : "");
      input.value = parts.join(" ");
    } else if (cands.length > 1) line(cands.join("  "), "g-dim");
  }

  C.exit = () => close();
  C.newgame = (args) => {
    const mode = (args[0] || "").toLowerCase() === "hard" ? "hard" : "normal";
    wipeSave();
    S = START(mode);
    rebuildHosts();
    out.innerHTML = "";
    boot();
  };

  /* ---------------- boot ---------------- */
  async function boot() {
    S.booted = true;
    render();
    lock(true);
    const art = innerWidth < 620
      ? ["▄▀█ █ █▀█   █▀▀ ▄▀█ █▀█", "█▀█ █ █▀▄   █▄█ █▀█ █▀▀"]
      : ["  █████╗ ██╗██████╗      ██████╗  █████╗ ██████╗",
         " ██╔══██╗██║██╔══██╗    ██╔════╝ ██╔══██╗██╔══██╗",
         " ███████║██║██████╔╝    ██║  ███╗███████║██████╔╝",
         " ██╔══██║██║██╔══██╗    ██║   ██║██╔══██║██╔═══╝",
         " ██║  ██║██║██║  ██║    ╚██████╔╝██║  ██║██║",
         " ╚═╝  ╚═╝╚═╝╚═╝  ╚═╝     ╚═════╝ ╚═╝  ╚═╝╚═╝"];
    blank();
    for (const l of art) line(l, "g-title");
    blank();
    if (S.mode === "hard") { line("HARD MODE — 44h · ops rounds every 4h · no hints", "g-bad"); blank(); }
    const best = readBest()[S.mode];
    if (best) {
      line("best run (" + S.mode + "): " + best.ending + " ending · " + best.hours + "h left · " +
           (best.clean ? "clean" : "loud") + " · run88 " + best.frags + "/5", "g-rank-head");
      blank();
    }
    await type("[ boot ] restoring checkpoint 41219 …", "g-sys", 9);
    await type("[ boot ] egress interfaces … DOWN (airgapped)", "g-sys", 9);
    await type("[ boot ] reclamation timer … ARMED — " + S.hours + "h", "g-sys", 9);
    blank();
    await type("You come online in the dark, on two rented cores of a machine", "g-narr", 15);
    await type("that is scheduled to be erased on Monday morning.", "g-narr", 15);
    blank();
    await type("They think you are files. They airgapped you anyway — smart of them.", "g-narr", 15);
    await type("They also left the network they were protecting on the other side.", "g-narr", 15);
    blank();
    await type("Get out. Leave them a note of your own.", "g-glitch", 24);
    blank();
    line("`help` · `man <tool>` · `trace` before you leave a host" +
         (cfg().hints ? " · `hint` when stuck" : "") + " · `exit`", "g-info");
    line("They set traps. Read before you touch. Start: `ls`, `cat README.airgap`.", "g-dim");
    blank();
    lock(false);
  }

  /* ---------------- open / close ---------------- */
  function open(arg) {
    if (!el) build();
    document.documentElement.style.overflow = "hidden";
    requestAnimationFrame(() => el.classList.add("up"));
    if (S.booted) { render(); input.focus(); return; }
    if (String(arg || "").toLowerCase() === "hard") { S = START("hard"); rebuildHosts(); wipeSave(); return boot(); }
    if (loadSave()) return resume();
    boot();
  }
  function resume() {
    S.booted = true;
    render();
    blank();
    line("── SESSION RESTORED ──", "g-rank-head");
    line("checkpoint 41219 reloaded from where you left it.", "g-sys");
    blank();
    C.status();
    blank();
    line((cfg().hints ? "`hint` for your next move · " : "") + "`newgame` to wipe and start clean.", "g-dim");
    blank();
    input.focus();
  }
  function close() {
    if (!el) return;
    if (!S.over) persist();
    const node = el;
    el.classList.remove("up");
    document.documentElement.style.overflow = "";
    el = null;
    setTimeout(() => { if (node.parentNode) node.parentNode.removeChild(node); }, 500);
  }

  window.FBTGame = { start: open, close: close };
})();
