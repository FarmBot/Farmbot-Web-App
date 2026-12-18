import { memoize } from "lodash";
import { Command, CommandAction } from "./interfaces";

export const normalizeCommandText = (text: string) => text
  .normalize("NFKD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLowerCase()
  .replace(/[^\p{L}\p{N}+-]+/gu, " ")
  .trim();

const MAX_SUBSEQUENCE_SCATTER_RATIO = 0.5;

const compactSubsequence = (queryCharacters: string[], text: string) => {
  const textCharacters = [...text];
  return textCharacters.some((character, start) => {
    if (character != queryCharacters[0]) { return false; }
    let queryIndex = 1;
    let textIndex = start + 1;
    while (queryIndex < queryCharacters.length
      && textIndex < textCharacters.length) {
      if (textCharacters[textIndex] == queryCharacters[queryIndex]) {
        queryIndex++;
      }
      textIndex++;
    }
    const scatter = textIndex - start - queryCharacters.length;
    return queryIndex == queryCharacters.length
      && scatter < queryCharacters.length * MAX_SUBSEQUENCE_SCATTER_RATIO;
  });
};

const commandScorer = (rawQuery: string) => {
  const query = normalizeCommandText(rawQuery);
  const tokens = query.split(" ");
  const characters = [...query];
  // Resource commands share the same actions and aliases across the garden.
  const normalize = memoize(normalizeCommandText);
  const nameWithAction = (name: string, action?: string) => action
    ? `${normalize(name)} ${normalize(action)}`.trim()
    : normalize(name);
  const namesFor = (command: Command, action?: CommandAction) => {
    const name = nameWithAction(command.name, action?.name);
    const english = nameWithAction(command.englishName, action?.englishName);
    return name == english ? [name] : [name, english];
  };
  return (command: Command, action?: CommandAction) => {
    if (!query) { return 1; }
    const names = namesFor(command, action);
    if (names.includes(query)) { return 1000; }
    if (names.some(text => text.startsWith(query))) { return 900; }
    const aliases = [...(command.aliases || []), ...(action?.aliases || [])]
      .map(normalize);
    if (aliases.includes(query)) { return 850; }
    if (tokens.length == 1 && names.some(text => text.includes(" " + query))) {
      return 800;
    }
    const all = [...names, ...aliases];
    if (tokens.every(token => all.some(text => text.includes(token)))) {
      return 700 - tokens.length;
    }
    if (query.length > 2
      && names.some(text => compactSubsequence(characters, text))) {
      return 200;
    }
    return 0;
  };
};

export const scoreCommand = (command: Command, rawQuery: string) =>
  commandScorer(rawQuery)(command);

export const searchCommands = (commands: Command[], query: string) => {
  const scoreFor = commandScorer(query);
  return commands
    .map(command => {
      const score = scoreFor(command);
      if (!command.actions?.length) { return { command, score }; }
      const actionMatches = command.actions
        .map(action => ({
          action,
          score: scoreFor(command, action),
        }))
        .filter(result => result.score > 0);
      const bestActionScore = Math.max(
        0, ...actionMatches.map(result => result.score));
      if (score >= bestActionScore) { return { command, score }; }
      const bestActions = actionMatches
        .filter(result => result.score == bestActionScore);
      return {
        command: { ...command, actions: bestActions.map(result => result.action) },
        score: bestActionScore,
      };
    })
    .filter(result => result.score > 0)
    .sort((a, b) => b.score - a.score
      || (b.command.searchPriority || 0) - (a.command.searchPriority || 0)
      || (b.command.priority || 0) - (a.command.priority || 0)
      || Number(!!a.command.unavailable) - Number(!!b.command.unavailable)
      || a.command.name.length - b.command.name.length
      || a.command.name.localeCompare(b.command.name))
    .map(result => result.command);
};
