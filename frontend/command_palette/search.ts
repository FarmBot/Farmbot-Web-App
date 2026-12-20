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
  if (!text.includes(queryCharacters[0])
    || !text.includes(queryCharacters[queryCharacters.length - 1])) {
    return false;
  }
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

const namesFor = (name: string, english: string) =>
  name == english ? [name] : [name, english];

const prepareCommands = (commands: Command[]) => {
  const normalize = memoize(normalizeCommandText);
  return commands.map(command => {
    const name = normalize(command.name);
    const english = normalize(command.englishName);
    const aliases = (command.aliases || []).map(normalize);
    const actions = command.actions?.map(action => ({
      action,
      names: namesFor(
        (name + " " + normalize(action.name)).trim(),
        (english + " " + normalize(action.englishName)).trim()),
      aliases: aliases.concat((action.aliases || []).map(normalize)),
    }));
    return { command, names: namesFor(name, english), aliases, actions };
  });
};

interface SearchText {
  names: string[];
  aliases: string[];
}

const commandScorer = (rawQuery: string) => {
  const query = normalizeCommandText(rawQuery);
  const tokens = query.split(" ");
  const characters = [...query];
  const word = " " + query;
  return ({ names, aliases }: SearchText) => {
    if (!query) { return 1; }
    if (names.includes(query)) { return 1000; }
    if (names.some(text => text.startsWith(query))) { return 900; }
    if (aliases.includes(query)) { return 850; }
    if (tokens.length == 1 && names.some(text => text.includes(word))) {
      return 800;
    }
    if (tokens.every(token => names.some(text => text.includes(token))
      || aliases.some(text => text.includes(token)))) {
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
  commandScorer(rawQuery)(prepareCommands([command])[0]);

// Build only on the first search and release the index with the command list.
export const createCommandSearch = (commands: Command[]) => {
  let index: ReturnType<typeof prepareCommands>;
  return (query: string) => {
    index ??= prepareCommands(commands);
    const score = commandScorer(query);
    return index
      .map(entry => {
        const { command, actions } = entry;
        const base = score(entry);
        if (!actions || base == 1000) { return { command, score: base }; }
        let best = base;
        const matches: CommandAction[] = [];
        for (const item of actions) {
          const result = score(item);
          if (result <= base || result < best) { continue; }
          if (result > best) {
            best = result;
            matches.length = 0;
          }
          matches.push(item.action);
        }
        return {
          command: best == base ? command : { ...command, actions: matches },
          score: best,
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
};

export const searchCommands = (commands: Command[], query: string) =>
  createCommandSearch(commands)(query);
