# Submission summary (draft)

Paste into the portal's summary box and trim to its limit. Replace nothing in square brackets before submitting.

## Short version (about 90 words)

Content Crew is a team of six Claude agents that plans, researches, writes, checks and designs a week of LinkedIn and Instagram posts for a small business. A Planner sets goals, a Researcher reads public web pages, a Strategist builds a reusable idea bank, a Writer drafts each post, a Brand Critic scores it and sends weak drafts back, and a Designer adds hashtags, picture prompts and slides. A live trace shows every step and hand-off. A person approves, edits or rejects every post; nothing is posted automatically.

## Longer version

**What it does.** A business owner describes their business once. Each week the crew produces a week of LinkedIn and Instagram posts that fit the brand, avoid repeating earlier weeks, and never invent figures. The owner reviews every post.

**How the agents work together.**
- The **Planner** turns the business and the week's focus into goals and research questions.
- The **Researcher** answers them with web search and page reading, and can only cite pages its tools actually returned.
- The **Strategist** turns the research into an *idea bank* of about 40 ideas and checks them with a tool (banned words, unsourced figures, repeated topics). The bank is reused for many weeks, so a normal week skips research and costs less.
- The **Writer** drafts one post per idea and checks it with its own tool (platform limits, brand rules).
- The **Brand Critic** scores the draft against the brand and sends it back with specific feedback, at most twice.
- The **Designer** adds hashtags, a picture prompt and carousel slides.
- A **person** approves, edits (with an instant re-check), or rejects each post with a reason.

**Claude and the key.** All agent calls go through the organizers' LiteLLM gateway. The key is only in server environment variables. The server limits each visitor per hour, reads the key's remaining budget from the gateway and pauses Claude runs before the budget is gone (so judging keeps its share), and has a kill switch. A free mode on Gemini lets visitors try the app at no Claude cost.

**Data.** All businesses are made up. The crew reads public web pages only. Nothing is stored on a server; weeks and idea banks live in the visitor's browser.

**Built with.** Next.js, Claude (Sonnet and Haiku) through LiteLLM, Gemini for free mode, Vercel.

## Links

- GitHub: [public repository URL]
- Live app: [production Vercel URL]
