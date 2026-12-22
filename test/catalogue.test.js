import test from "node:test";
import assert from "node:assert/strict";
import { CATALOGUE, CATEGORY_COUNTS } from "../src/catalogue.js";
import { createStarLayout } from "../src/distribution.js";

test("the implemented catalogue has a stable unique ID for every safe title", () => {
  assert.equal(CATALOGUE.length, 106);
  assert.equal(new Set(CATALOGUE.map((item) => item.id)).size, CATALOGUE.length);
  assert.ok(CATALOGUE.every((item) => item.title.length > 0));
  assert.deepEqual(CATEGORY_COUNTS, { looks: 27, personality: 27, "just-random": 52 });
});

test("the seed creates the same full-sphere positions and appearance each time", () => {
  const first = createStarLayout(CATALOGUE, 2242024);
  const second = createStarLayout(CATALOGUE, 2242024);
  assert.deepEqual(first, second);
  assert.notDeepEqual(first, createStarLayout(CATALOGUE, 2242025));
  assert.ok(first.every(({ position, distance }) => Math.abs(Math.hypot(...position) - distance) < 1e-9));
  const octants = new Set(first.map(({ position }) => position.map((coordinate) => coordinate >= 0 ? 1 : 0).join("")));
  assert.equal(octants.size, 8);
});

test("category metadata does not influence star positions", () => {
  const changedCategories = CATALOGUE.map((item) => ({ ...item, category: "same-category" }));
  assert.deepEqual(
    createStarLayout(CATALOGUE, 2242024).map(({ position }) => position),
    createStarLayout(changedCategories, 2242024).map(({ position }) => position),
  );
});

test("the four corrected Looks titles have no stored leading numbers", () => {
  const expected = [
    ["looks-024", "Her flexible back"],
    ["looks-025", "Her thighs"],
    ["looks-026", "Her touch"],
    ["looks-027", "Her waist"],
  ];
  for (const [id, title] of expected) {
    const item = CATALOGUE.find((entry) => entry.id === id);
    assert.equal(item?.category, "looks");
    assert.equal(item?.title, title);
  }
});

test("title edits preserve IDs and selection hit areas do not overlap", () => {
  const edited = CATALOGUE.map((item, index) => ({ ...item, title: `Edited ${index}` }));
  assert.deepEqual(edited.map(({ id }) => id), CATALOGUE.map(({ id }) => id));
  const layout = createStarLayout(CATALOGUE, 2242024);
  const heart = [0, 0.25, -19.5];
  for (let i = 0; i < layout.length; i += 1) {
    const item = layout[i];
    const heartDistance = Math.hypot(item.position[0] - heart[0], item.position[1] - heart[1], item.position[2] - heart[2]);
    assert.ok(heartDistance > 3.25 + item.hitRadius + 0.15);
    for (let j = i + 1; j < layout.length; j += 1) {
      const other = layout[j];
      const distance = Math.hypot(...item.position.map((coordinate, axis) => coordinate - other.position[axis]));
      assert.ok(distance > item.hitRadius + other.hitRadius + 0.15);
    }
  }
});

test("the heart-obscured star moves alone and is visibly clickable in portrait", () => {
  const baselineCatalogue = CATALOGUE.map((item) => item.id === "looks-016" ? { ...item, id: "looks-016-baseline" } : item);
  const baseline = createStarLayout(baselineCatalogue, 2242024);
  const layout = createStarLayout(CATALOGUE, 2242024);
  const moved = layout.find((star) => star.id === "looks-016");
  const original = baseline.find((star) => star.id === "looks-016-baseline");
  assert.deepEqual(moved.position, [5, 13, -24]);
  assert.notDeepEqual(moved.position, original.position);
  for (const property of ["hitRadius", "tone", "scale", "phase", "brightness"]) assert.equal(moved[property], original[property]);
  for (const star of layout.filter((item) => item.id !== "looks-016")) {
    const unchanged = baseline.find((item) => item.id === star.id);
    assert.deepEqual(star.position, unchanged.position);
  }

  const rayLength = Math.hypot(...moved.position);
  const rayDirection = moved.position.map((coordinate) => coordinate / rayLength);
  const heart = [0, 0.25, -19.5];
  const alongRay = heart.reduce((sum, coordinate, axis) => sum + coordinate * rayDirection[axis], 0);
  const heartMissDistance = Math.hypot(...heart.map((coordinate, axis) => coordinate - alongRay * rayDirection[axis]));
  assert.ok(heartMissDistance > 3.25 + moved.hitRadius);

  const heartDistance = Math.hypot(...heart);
  const heartDirection = heart.map((coordinate) => coordinate / heartDistance);
  const angularSeparation = Math.acos(rayDirection.reduce((sum, coordinate, axis) => sum + coordinate * heartDirection[axis], 0));
  const heartGlowRadius = 3.8 * 4.6 / 2;
  const heartGlowAngle = Math.atan2(heartGlowRadius, heartDistance);
  const starHitAngle = Math.asin(moved.hitRadius / rayLength);
  assert.ok(angularSeparation > heartGlowAngle + starHitAngle, "the star hit area clears the visible heart glow");

  const verticalHalfFov = Math.tan(65 * Math.PI / 360);
  const portraitAspect = 390 / 844;
  const horizontalHalfFov = verticalHalfFov * portraitAspect;
  const projectedX = moved.position[0] / (-moved.position[2] * horizontalHalfFov);
  const projectedY = moved.position[1] / (-moved.position[2] * verticalHalfFov);
  const projectedRadiusX = moved.hitRadius / (-moved.position[2] * horizontalHalfFov);
  const projectedRadiusY = moved.hitRadius / (-moved.position[2] * verticalHalfFov);
  assert.ok(Math.abs(projectedX) + projectedRadiusX < 1, "the full star hit area fits inside the portrait viewport horizontally");
  assert.ok(Math.abs(projectedY) + projectedRadiusY < 1, "the full star hit area fits inside the portrait viewport vertically");
  assert.equal(CATALOGUE.find((item) => item.id === moved.id)?.title, "Her lil ears");
});

test("the creator dedication preserves the supplied message and heart is separate from the catalogue", async () => {
  const { SETTINGS } = await import("../src/settings.js");
  assert.equal(SETTINGS.dedication, "hello blub ha i bet you werent expecting me to make this were you now hm i bet not, well nope you said i dont make you feel special and i want to change that and this is the first of many things that i wanna do for you so you feel special ehehe, hmm i hope you know i love you lil baby i really mean it and i always want you to dam remember that cuz i MEAN IT. you can come read this message whenever you need a reminder or if you miss me or anything or when we beef or literally anytime ugh cuz its always here for your disposal bub i hope you do that yep. just an fyi this is not an apology gesture this is a speciality gesture so cmon dont mix it up, this will be the first of many, because you are such an amazing and beautiful person in and out and your perfect for me, you belong to me and i belong to you and i want to marry you and spend the rest of my life with you because i love you! hm anyways how this works is you tap a star and it shows one thing i love about you, theres over 100 so enjoy! i even added music and motion controls since i know youll be using this on your phone! anyways i hope you like this baby");
  assert.ok(CATALOGUE.every((item) => item.id !== "saishas-glow-heart"));
});
