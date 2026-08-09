export interface PlanChecklistItem {
  text: string;
  checked: boolean;
  children: PlanChecklistItem[];
}

export interface PlanChecklist {
  items: PlanChecklistItem[];
  completed: number;
  total: number;
}

export function parsePlanChecklist(contents: string | null | undefined): PlanChecklist {
  if (!contents) {
    return { items: [], completed: 0, total: 0 };
  }

  const items: PlanChecklistItem[] = [];
  const stack: Array<{ indent: number; item: PlanChecklistItem }> = [];
  let completed = 0;
  let total = 0;

  for (const line of contents.split(/\r?\n/)) {
    const match = /^(\s*)[-*]\s+\[([ xX])\]\s+(.+?)\s*$/.exec(line);
    if (!match) {
      continue;
    }
    const indent = indentationWidth(match[1] ?? "");
    const item: PlanChecklistItem = {
      text: match[3] ?? "",
      checked: (match[2] ?? "").toLowerCase() === "x",
      children: [],
    };
    while (stack.length > 0 && stack[stack.length - 1]!.indent >= indent) {
      stack.pop();
    }
    const parent = stack[stack.length - 1]?.item;
    if (parent) {
      parent.children.push(item);
    } else {
      items.push(item);
    }
    stack.push({ indent, item });
    total += 1;
    if (item.checked) {
      completed += 1;
    }
  }

  return { items, completed, total };
}

function indentationWidth(value: string): number {
  let width = 0;
  for (const character of value) {
    width += character === "\t" ? 2 : 1;
  }
  return width;
}
