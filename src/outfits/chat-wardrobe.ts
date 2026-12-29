// ── Clothing: what each person wears in one chat's photos ───────────────────
//
// 9.1.13. Chat menu › 👕 Clothing. Stored on the chat's contact (the character
// for a one-to-one chat, the group for a group) as wardrobe: { personId: text }.
//   no wardrobe       automatic, as before (Cast, outfit apps, daily outfit,
//                     the last snapshot's clothes);
//   wardrobe[id] = "x"  photos show them in x, over everything else;
//   wardrobe[id] = ""   nothing fixed: the photo dresses them for the scene.
// Once the menu is saved, everyone in it is set or blank. "Back to automatic"
// removes the wardrobe.

type ChatWardrobePick = { mode: "set"; outfit: string } | { mode: "scene" };

function chatWardrobeOf(chat: ChatContact | null | undefined): Record<string, string> | null {
    const w = chat && (chat as any).wardrobe;
    return w && typeof w === "object" && !Array.isArray(w) ? w as Record<string, string> : null;
}

// What this chat says about one person, or null when the chat leaves it automatic.
async function chatWardrobePick(chatId: string | undefined, personId: string | undefined): Promise<ChatWardrobePick | null> {
    if (!chatId || !personId) return null;
    try {
        const st = await getChatState();
        const w = chatWardrobeOf(st.contacts.find(c => c.lorebookId === chatId));
        if (!w || !Object.prototype.hasOwnProperty.call(w, personId)) return null;
        const v = String(w[personId] || "").trim();
        return v ? { mode: "set", outfit: v } : { mode: "scene" };
    } catch { return null; }
}

// outfitFor, with this chat's Clothing first. "" for scene (nothing fixed).
async function chatOutfitFor(chatId: string | undefined, lorebookId: string | undefined, name: string, castE: CameraCastEntry | undefined, appId: string = "messenger", allowIntimate: boolean = false): Promise<string> {
    const pick = await chatWardrobePick(chatId, lorebookId);
    if (pick) return pick.mode === "set" ? pick.outfit : "";
    return await outfitFor(lorebookId, name, castE, appId, allowIntimate);
}

// The people in a chat: its characters, then you.
async function chatWardrobePeople(chatId: string): Promise<{ id: string; name: string }[]> {
    const st = await getChatState();
    const chat = st.contacts.find(c => c.lorebookId === chatId);
    if (!chat) return [];
    const ids = chat.isGroup ? (chat.memberIds || []) : [chat.lorebookId];
    const out: { id: string; name: string }[] = [];
    for (const id of ids) {
        if (!id || id === SYSTEM_ID || id === st.currentPersonaId || out.some(p => p.id === id)) continue;
        out.push({ id, name: await resolveDisplayName(id) });
    }
    if (st.currentPersonaId) out.push({ id: st.currentPersonaId, name: `${await resolveDisplayName(st.currentPersonaId)} (you)` });
    return out;
}

async function chatWardrobeLabel(chatId: string): Promise<string> {
    const w = chatWardrobeOf((await getChatState()).contacts.find(c => c.lorebookId === chatId));
    if (!w) return "automatic";
    const n = Object.values(w).filter(v => String(v || "").trim()).length;
    return n ? `${n} set` : "dressed for the scene";
}

async function saveChatWardrobe(chatId: string, w: Record<string, string> | null): Promise<void> {
    const st = await getChatState();
    const c = st.contacts.find(x => x.lorebookId === chatId);
    if (!c) return;
    if (w) (c as any).wardrobe = w; else delete (c as any).wardrobe;
    await saveChatState(st);
}

async function openChatWardrobe(chatId: string, draft?: Record<string, string>): Promise<void> {
    const people = await chatWardrobePeople(chatId);
    if (!people.length) { api.v1.ui.toast("No one to dress in this chat.", { type: "info" }); return; }
    const saved = chatWardrobeOf((await getChatState()).contacts.find(c => c.lorebookId === chatId));
    const vals: Record<string, string> = {};
    for (const p of people) vals[p.id] = draft && p.id in draft ? draft[p.id] : String(saved?.[p.id] || "");
    // What photos use now when nothing is set here (Cast, outfit apps, daily outfit).
    const now: Record<string, string> = {};
    let castAll: Record<string, CameraCastEntry> = {};
    try { if (await getCastEverywhere()) castAll = await getCameraCast(); } catch {}
    for (const p of people) {
        const nm = p.name.replace(/ \(you\)$/, "");
        try { now[p.id] = (await outfitFor(p.id, nm, castAll[nm.toLowerCase()], "messenger", true)).trim(); } catch { now[p.id] = ""; }
    }
    let h: any = null;
    const reopen = async () => { try { await h?.close(); } catch {} await openChatWardrobe(chatId, { ...vals }); };
    const small = { fontSize: "0.72em", opacity: "0.6", margin: "1px 0 2px", lineHeight: "1.35" };
    const btn = { fontSize: "0.75em", padding: "2px 8px", margin: "0 4px 0 0" };
    const rows: any[] = [];
    for (const p of people) {
        rows.push(api.v1.ui.part.text({ text: p.name, style: { fontWeight: "bold", fontSize: "0.85em", margin: "8px 0 2px" } }));
        rows.push(api.v1.ui.part.multilineTextInput({
            placeholder: "Blank: dressed for the scene",
            initialValue: vals[p.id],
            onChange: (v: string) => { vals[p.id] = String(v || ""); },
            style: { width: "100%", minHeight: "44px" }
        }));
        const automatic = !saved || !Object.prototype.hasOwnProperty.call(saved, p.id);
        if (now[p.id]) rows.push(api.v1.ui.part.text({ text: `${automatic ? "Photos use now" : "Without this, photos would use"}: ${now[p.id].slice(0, 200)}`, style: small }));
        const extra: any[] = [];
        if (now[p.id]) extra.push(api.v1.ui.part.button({ text: "Use that", style: btn, callback: async () => { vals[p.id] = now[p.id]; await reopen(); } }));
        if (vals[p.id].trim()) extra.push(api.v1.ui.part.button({ text: "Clear", style: btn, callback: async () => { vals[p.id] = ""; await reopen(); } }));
        if (extra.length) rows.push(api.v1.ui.part.row({ content: extra, style: { margin: "2px 0" } }));
    }
    const actions: any[] = [];
    if (people.length === 2) actions.push(api.v1.ui.part.button({
        text: "\u21C4 Swap",
        style: { flex: "1" },
        callback: async () => { const [a, b] = people; const t = vals[a.id]; vals[a.id] = vals[b.id]; vals[b.id] = t; await reopen(); }
    }));
    actions.push(api.v1.ui.part.button({
        text: "Save",
        style: { flex: "1", fontWeight: "bold" },
        callback: async () => {
            const w: Record<string, string> = {};
            for (const p of people) w[p.id] = vals[p.id].replace(/\s+/g, " ").trim().slice(0, 600);
            await saveChatWardrobe(chatId, w);
            try { await h?.close(); } catch {}
            api.v1.ui.toast("Clothing saved for this chat.", { type: "success" });
        }
    }));
    h = await navModalOpen({
        title: "\u{1F455} Clothing in this chat",
        size: "small",
        content: [
            api.v1.ui.part.text({ text: "What each person wears in photos from this chat. Leave it blank and each photo dresses them to fit the scene. Old photos are not changed.", style: { fontSize: "0.76em", opacity: "0.7", margin: "0 0 4px" } }),
            ...rows,
            api.v1.ui.part.row({ content: actions, style: { gap: "6px", margin: "10px 0 4px" } }),
            ...(saved ? [api.v1.ui.part.button({
                text: "Back to automatic",
                style: { width: "100%", fontSize: "0.78em", opacity: "0.8" },
                callback: async () => {
                    await saveChatWardrobe(chatId, null);
                    try { await h?.close(); } catch {}
                    api.v1.ui.toast("This chat's clothing is automatic again.", { type: "info" });
                }
            })] : []),
            api.v1.ui.part.text({ text: "Automatic uses the Camera Cast, outfit apps, the daily outfit and the last snapshot.", style: { ...small, textAlign: "center", marginTop: "6px" } })
        ]
    });
}
