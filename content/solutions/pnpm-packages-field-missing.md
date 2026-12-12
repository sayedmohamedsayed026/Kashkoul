---
title: pnpm install بيفشل بـ "packages field missing or empty"
date: 2026-12-11T23:01:00+02:00
searchTitle: pnpm install: packages field missing or empty
tags: pnpm, yaml, next.js, windows
problem: pnpm install بيوقف بخطأ إن حقل packages ناقص أو فاضي في pnpm-workspace.yaml.
source: https://chatgpt.com/share/6b1d7096-e214-83ea-8415-4e0327f49009
---

## error

```
D:\github\yasser-portfolio> pnpm install
 ERROR  packages field missing or empty
For help, run: pnpm help install
```

## cause

السبب ملف `pnpm-workspace.yaml`. pnpm بيتوقع فيه حقل `packages`، والملف في المشروع فيه `allowBuilds` بس، فمش لاقي حقل `packages` صحيح.

المشروع Next.js تطبيق واحد، مش Monorepo.

## fix

1. افتح `pnpm-workspace.yaml` في جذر المشروع.
2. ضيف حقل `packages` فاضي فوق `allowBuilds` (الشكل النهائي تحت).
3. سيب `package.json` زي ما هو من غير أي تعديل.
4. شغّل `pnpm install` تاني.

```
packages: []

allowBuilds:
  unrs-resolver: true
```
