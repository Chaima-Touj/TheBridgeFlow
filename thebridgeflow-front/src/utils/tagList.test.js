import test from "node:test";
import assert from "node:assert/strict";
import { hasTagSeparator, mergeTags, splitTags } from "./tagList.js";

test("a pasted comma-separated list becomes one tag per technology", () => {
  const text = "Angular 12, Spring Boot, Spring Security, JWT, MySQL, Spring Data JPA, REST API, Swagger, GitLab, UML, Scrum, Jira";
  assert.deepEqual(splitTags(text), ["Angular 12", "Spring Boot", "Spring Security", "JWT", "MySQL", "Spring Data JPA", "REST API", "Swagger", "GitLab", "UML", "Scrum", "Jira"]);
});

test("other separators and list bullets are handled, names stay intact", () => {
  assert.deepEqual(splitTags("React;Node.js\n- Docker\n• CI/CD | C++.\n\n  ,  "), ["React", "Node.js", "Docker", "CI/CD", "C++"]);
  assert.deepEqual(splitTags("  ASP.NET   Core  "), ["ASP.NET Core"]);
  assert.equal(hasTagSeparator("Angular 12"), false);
  assert.equal(hasTagSeparator("Angular, React"), true);
});

test("merge skips duplicates (any case), too long names and the limit", () => {
  const { tags, added, rejected } = mergeTags(["React"], ["react", "Vue", "x".repeat(61), "Vue", "Svelte"], { max: 3 });
  assert.deepEqual(tags, ["React", "Vue", "Svelte"]);
  assert.equal(added, 2);
  assert.deepEqual(rejected, { duplicates: 2, tooLong: 1, overLimit: 0 });
  assert.equal(mergeTags(["a", "b", "c"], ["d"], { max: 3 }).rejected.overLimit, 1);
});
