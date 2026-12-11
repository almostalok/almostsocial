# AlmostSocial design system

AlmostSocial is an editorial workspace for creators. The landing page explains the workflow and gives visitors a real entry point. The application helps people work through evidence, drafts, reviews, visuals, and publication decisions.

The reference for the landing page is Agentframe’s editorial hierarchy, narrow navigation, photographic composition, and interactive entry card. Render those ideas through AlmostSocial’s own identity, content, and imagery. [Agentframe reference](https://rbp-agentframe-template.vercel.app/)

## Color

| Role | Landing page | Workspace |
| --- | --- | --- |
| Background | Warm paper `#f7f6f2` | Charcoal `#101113` |
| Working surface | Off-white `#fffefa` | Dark panel `#191c1a` |
| Text | Ink `#191f29` | Light ink `#f1f2ec` |
| Secondary text | Slate `#525b68` | Soft gray `#b3b8b1` |
| Border | Neutral rule `#d9d9d3` | Neutral line `#353a35` |
| Primary action | Cobalt `#2447d2` with white text | Lime `#dbf478` with dark text `#1c2608` |

Use one primary accent per surface. Reserve workspace success, warning, and error colors for actual states. Pair status color with words such as **Review**, **Approved**, and **Manually posted**.

Use the split **A** mark on the cobalt tile for the landing page, workspace, and browser icon. Keep the diagonal gap and the warm paper fill intact at small sizes. [Vector mark](public/mark.svg)

## Type and spacing

- Use Instrument Serif for large marketing headings and its italic face to emphasize a phrase. The fonts are bundled with the app. Use a system sans for navigation, descriptions, labels, and controls. Reserve monospace for short labels, version information, and technical values.
- Use sans-serif headings in the workspace so long titles, controls, and status remain easy to scan. Use body text around 14–16 px and make help text secondary through placement and color.
- Use 4, 8, 12, 16, 24, 32, 48, and 64 px spacing as the starting scale. Keep the landing grid at a maximum of 1120 px with 32 px gutters on desktop and 16 px on narrow screens. Use thin rules at section and panel boundaries. Use radius around 7 px for controls and 8–12 px for panels.

## Landing page

- Use a compact header with a wordmark, in-page navigation, and **Open workspace**. Lead with one headline, a short description, and clear entry actions.
- Place one original photographic landscape beneath the hero copy. Pair it with one functional card. The starter card chooses a bundled example, then opens an editable brief. A fresh workspace completes setup first. Selecting an example does not start a run or call a provider.
- Explain the workflow in three grouped steps. Show a real product screenshot alongside the Studio description. End with the local operation details and a portable download link.
- Stack content and controls in reading order on narrow screens. Keep anchors and the primary action visible. Use assets such as fonts and images from the app so the portable page works offline.

## Workspace patterns

| Surface | Pattern |
| --- | --- |
| Overview | Put work that needs attention first. Give drafts, upcoming posts, and run history distinct places. |
| Discover and New content | Collect the topic first, then evidence and targets. Label provider use and make job submission explicit. |
| Content Studio | Give the editor the most space. Keep review, evidence, and planning nearby. On mobile, give editing and review their own panels with labeled controls. |
| Visual Studio | Keep image brief, preview, and asset status together. Identify owned and generated media. |
| Calendar | Show planned time with the workspace timezone. Keep planning status and manual publication distinct. |
| Settings | Group runtime, providers, data export, and workspace deletion. Confirm actions that remove data or discard edits. |

## Interaction and accessibility

- Use one descriptive page heading and a logical heading order. Use links for navigation and buttons for actions. Label controls and make keyboard focus visible. Target 44 px touch controls on marketing and common mobile actions.
- Give waiting, empty, failed, and completed states copy tied to what the operator can do next. Keep draft content visible when a review or optional image job fails.
- Keep the marketing route at `/` and the workspace entry at `/workspace`. Direct workspace links remain available for existing drafts, runs, and settings.
- Check desktop and narrow layouts. Use Playwright to verify the landing-to-workspace path, a starter across onboarding, and the existing draft workflow.
