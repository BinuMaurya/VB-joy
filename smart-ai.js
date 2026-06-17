export function smartAISearch(query) {
  const text = query.toLowerCase();

  let category = "general";
  let intent = "explore";
  let budget = null;

  if (
    text.includes("shoe") ||
    text.includes("jeans") ||
    text.includes("dress")
  ) {
    category = "fashion";
  }

  if (
    text.includes("cream") ||
    text.includes("makeup") ||
    text.includes("skin")
  ) {
    category = "beauty";
  }

  if (
    text.includes("food") ||
    text.includes("snacks") ||
    text.includes("grocery")
  ) {
    category = "food";
  }

  if (text.includes("under")) {
    intent = "budget";
    const match = text.match(/\d+/);
    if (match) budget = Number(match[0]);
  }

  if (text.includes("best") || text.includes("for")) {
    intent = "problem";
  }

  return {
    query,
    category,
    intent,
    budget
  };
}
