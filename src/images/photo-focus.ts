// ── Photos: who the camera focuses on, per chat ─────────────────────────────
//
// 9.1.13. Each chat picks who photos sent in it show:
//   ""        anyone (the photo line decides);
//   "sender"  only whoever sends the photo ("Photos: just them" before);
//   an id     only that person: a character in the chat, or you.
// Stored on the chat's contact (the character for a one-to-one chat, the group
// for a group). soloPhotos: true from before counts as "sender".
// Applies to photos taken now in Messenger. Old photos and the Camera app keep
// their own people.

function photoFocusOf(chat: ChatContact | null | undefined): string {
    if (!chat) return "";
    if (typeof chat.photoFocus === "string") return chat.photoFocus;
    return chat.soloPhotos === true && !chat.isGroup ? "sender" : "";
}

// The person a photo must show only, or null for anyone.
function photoFocusContact(state: ChatStorage, chat: ChatContact | null | undefined, sender: ChatContact | null | undefined): ChatContact | null {
    const f = photoFocusOf(chat);
    if (!f) return null;
    if (f === "sender") return sender || null;
    const c = state.contacts.find(x => x.lorebookId === f && !x.isGroup);
    if (c) return c;
    if (f === state.currentPersonaId) return { lorebookId: f, displayName: String(state.currentPersonaId) } as ChatContact;
    return null;   // someone no longer in the story: back to anyone
}

// The choices for a chat, in order.
async function photoFocusChoices(chatId: string): Promise<{ value: string; label: string }[]> {
    const st = await getChatState();
    const chat = st.contacts.find(c => c.lorebookId === chatId);
    if (!chat) return [];
    const me = await resolveDisplayName(st.currentPersonaId);
    const out: { value: string; label: string }[] = [{ value: "", label: "Anyone" }];
    if (chat.isGroup) {
        out.push({ value: "sender", label: "Just whoever sends it" });
        for (const id of chat.memberIds || []) {
            if (!id || id === SYSTEM_ID || id === st.currentPersonaId) continue;
            out.push({ value: id, label: `Just ${await resolveDisplayName(id)}` });
        }
    } else {
        out.push({ value: "sender", label: `Just ${chat.displayName}` });
    }
    out.push({ value: st.currentPersonaId, label: `Just ${me} (you)` });
    return out;
}
async function photoFocusLabel(chatId: string): Promise<string> {
    const st = await getChatState();
    const chat = st.contacts.find(c => c.lorebookId === chatId);
    const f = photoFocusOf(chat);
    const hit = (await photoFocusChoices(chatId)).find(o => o.value === f);
    return hit ? hit.label : "Anyone";
}
async function setPhotoFocus(chatId: string, value: string): Promise<void> {
    const st = await getChatState();
    const c = st.contacts.find(x => x.lorebookId === chatId);
    if (!c) return;
    c.photoFocus = value;
    c.soloPhotos = value === "sender" && !c.isGroup;   // older code and exports still read this
    await saveChatState(st);
}
async function openPhotoFocusPicker(chatId: string, after?: () => Promise<void>): Promise<void> {
    const choices = await photoFocusChoices(chatId);
    const cur = photoFocusOf((await getChatState()).contacts.find(c => c.lorebookId === chatId));
    let h: any = null;
    h = await navModalOpen({
        title: "\u{1F4F7} Photos in this chat show",
        size: "small",
        content: [
            api.v1.ui.part.text({ text: "Photos sent in this chat from now on. Old photos and the Camera app are not changed.", style: { fontSize: "0.76em", opacity: "0.7", margin: "0 0 6px" } }),
            ...choices.map(o => api.v1.ui.part.button({
                text: (o.value === cur ? "\u2713 " : "") + o.label,
                style: { width: "100%", margin: "2px 0", fontWeight: o.value === cur ? "bold" : "normal" },
                callback: async () => {
                    await setPhotoFocus(chatId, o.value);
                    try { await h?.close(); } catch {}
                    api.v1.ui.toast(`Photos in this chat: ${o.label.toLowerCase()}.`, { type: "info" });
                    if (after) await after();
                }
            }))
        ]
    });
}
