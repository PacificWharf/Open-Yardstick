# Secondary Knowledge Assessment implementation plan

## Status and purpose

This is the approved authoring blueprint for the Secondary Knowledge Assessment (SKA), pronounced
“skah.” It records the planned exams, category allocations, scoring, and scope for implementation.
Mathematics and [Science](../../tests/ska-s.json) are complete in version 1.0.0, with all 200
questions approved in each exam. Science includes 40 original image resources. The remaining exams
still require drafting and question approval. This plan does not implement a combined battery score
or battery administration features.

The design scenario is a student completing high school and taking comprehensive final exams.
Questions should assess the knowledge and reasoning a student should retain and apply after a
substantial US high-school education. This is an original assessment design, not an official diploma
requirement, credential, or claim of equivalence to a particular state's curriculum.

The [project README](../../README.md) remains the source of truth for project scope. Follow the
[test-format contract](../test-formats.md), [grading rules](../grading.md), and
[administration contract](../administration.md) when creating examination files. Image questions
also follow the [local image-resource contract](../multimodal.md).

## Exam inventory and scoring

| Exam                | Title                          | ID and filename             | Questions |
| ------------------- | ------------------------------ | --------------------------- | --------: |
| SKA-M               | Mathematics                    | `ska-m`, `tests/ska-m.json` |       200 |
| SKA-R               | Reading and Language           | `ska-r`, `tests/ska-r.json` |       200 |
| SKA-S               | Science                        | `ska-s`, `tests/ska-s.json` |       200 |
| SKA-G               | Geography and World Cultures   | `ska-g`, `tests/ska-g.json` |       200 |
| SKA-C               | US Government and Civics       | `ska-c`, `tests/ska-c.json` |       200 |
| SKA-E               | Economics and Personal Finance | `ska-e`, `tests/ska-e.json` |       200 |
| SKA-H               | US and World History           | `ska-h`, `tests/ska-h.json` |       200 |
| SKA-D               | Digital Literacy and Computing | `ska-d`, `tests/ska-d.json` |       200 |
| **Total questions** |                                |                             | **1,600** |

Each SKA exam uses `standard-1`, metadata level `secondary`, and uniform scoring:

- Correct: **1** point.
- Incorrect: **0** points.
- Valid skip, when enabled for the run: **0** points.
- Maximum per exam: **200** points. Each exam retains its own score; there is no combined score.

The current broader scoring plan is recorded here for continuity. It does not change existing exams
or make scoring automatic by metadata level; scoring belongs in each examination definition.

| Assessment level                         | Correct | Incorrect | Skip |
| ---------------------------------------- | ------: | --------: | ---: |
| Elementary (EKA)                         |       1 |         0 |    0 |
| Secondary (SKA)                          |       1 |         0 |    0 |
| Undergraduate                            |       1 |     -0.25 |    0 |
| Graduate (`postgraduate` metadata level) |       1 |      -0.5 |    0 |

Undergraduate and graduate exam inventories and question counts remain undecided.

## Shared authoring targets

Each question belongs to exactly one reporting category, even when it draws on several skills.
Category counts below are the planned allocation for each complete exam.

Use this additional distribution within each exam:

| Authoring classification          | Questions |
| --------------------------------- | --------: |
| Foundational knowledge and skills |        50 |
| Application                       |       100 |
| Analysis or synthesis             |        50 |
| **Total**                         |   **200** |

These classifications are authoring targets layered across subject categories, not extra questions,
new format fields, or empirically calibrated difficulty ratings. Give each question one primary
classification. Application and analysis should require meaningful reasoning, including multistep
problems, unfamiliar scenarios, comparison of evidence, and integration of concepts.

Retain foundational questions that require knowing a concept without having its definition supplied.
Include substantial passages, paired sources, tables, experimental results, and explicit scenarios
where appropriate. Use original questions and original or appropriately licensed source materials;
SAT and ACT inform coverage and style, not permission to reproduce their question banks.

Reuse EKA-M, EKA-R, and EKA-S conventions for metadata voice, references, limitations, stable opaque
question IDs, and explicit response instructions. Preserve deterministic grading. The exact mix of
choice, numeric, and pattern responses is to be decided during subject authoring.

## Image-question strategy

Use one mixed text-and-image examination per subject. Image questions count within the existing
200-question total and subject categories; they are not extra questions or separate reporting
categories. Scoring remains 1/0/0 for every question. Include images when interpreting a graph, map,
diagram, or visual source contributes to the skill being assessed. Keep ordinary prose and equations
as text and omit decorative images.

| Exam  | Image-dependent questions | Intended material                                                         |
| ----- | ------------------------: | ------------------------------------------------------------------------- |
| SKA-M |                        40 | Graphs, geometric figures, statistical displays, and probability diagrams |
| SKA-R |                      5–15 | Charts, infographics, and visual evidence accompanying passages           |
| SKA-S |                     35–50 | Experimental setups, circuits, cells, geological sections, and graphs     |
| SKA-G |                     40–60 | Maps, population pyramids, climate graphs, and spatial patterns           |
| SKA-C |                      5–15 | Institutional diagrams, electoral maps, and civic data                    |
| SKA-E |                     20–30 | Supply-and-demand graphs, economic trends, and financial statements       |
| SKA-H |                     10–20 | Historical maps, timelines, political cartoons, and primary-source images |
| SKA-D |                     20–30 | Flowcharts, networks, spreadsheets, and interface examples                |

Mathematics and Science each contain 40 approved image-dependent and 160 text-only questions. The
remaining subjects have planning ranges, not rigid quotas; settle their category allocations during
authoring. These counts refer to questions requiring images, not unique image files. Several
questions may share a resource when each question remains independently answerable.

### Image authoring and review

Generate mathematical and technical figures from explicit coordinates, dimensions, or data so their
geometry and plotted values are reproducible. Inspect the rendered image for accuracy, labels, and
legibility. Use strong contrast and sufficient resolution; color must not be the only way to
distinguish necessary information. Avoid questions whose difficulty comes from tiny text, unusual
fonts, compression artifacts, or incidental OCR challenges.

State “not drawn to scale” when relevant. If measurement from an image is required, provide a
reliable scale and an explicit precision requirement. Keep figure labels such as P, Q, and R
distinct from shuffled answer-choice labels such as A, B, and C. Image questions retain the existing
objective answer types; interpreting a figure does not require drawing or submitting an image.

Review questions in batches of five, showing the actual image with its question, choices when
applicable, answer, and worked explanation. Approval covers the image and wording together. Worked
explanations and answer keys are reviewer material and must not enter model prompts. Check source
permissions and attribution for externally authored images, and record appropriate references in
exam metadata.

### Resource organization

Follow [ARKA](../../tests/arka.json): its examination JSON declares image resources, questions
reference their IDs, and the binary files live beneath `tests/resources/arka/`. SKA uses the same
layout, with a separate folder for each exam:

```text
tests/
  ska-m.json
  resources/
    ska-m/
      F82C01.png
```

For example, the top-level resource declaration in `ska-m.json` would contain:

```json
"resources": {
    "F82C01": {
        "type": "image",
        "value": "resources/ska-m/F82C01.png"
    }
}
```

The question references it with `"resources": ["F82C01"]`. Use stable resource IDs and list multiple
resources in their intended presentation order. Resources may mix literal text and images. Keep
source/permission notes in metadata rather than adding fields to resource objects. This example is
an authoring convention, not an additional required schema field or a resource already created.

Deliver PNG/JPEG files using relative forward-slash paths beneath the examination directory; do not
embed image bytes or use remote URLs in exam definitions. Copy each JSON and its resource folder
together. Downloading or uploading the JSON alone does not package its image files. Consult the
[resource contract](../multimodal.md) for validation and preparation: current limits are 8 MiB per
file, 64 MiB of unique binary content per exam, and 16 million pixels per image. All declared images
must be available and valid even when preparing a text-only subset.

### Administration and interpretation

Use the existing Text-only and Image-dependent modality controls to select the full exam or a
subset. The runner derives modality from resource references; do not add a modality field or create
a separate text-only edition. Never omit a required image or replace it with an explanatory text
fallback. Image interpretation errors and skips follow ordinary scoring.

Report selected question counts and available points. A text-only subset is not a score out of 200
or a full assessment of the planned subject coverage. Compare models on the same examination
version, resource content, and selected questions under comparable administration conditions.
Changing a figure changes the examination fingerprint; publish approved figure revisions with an
identifiable new exam version and preserve earlier results.

## SKA-M — Mathematics

| Category                                                         | Questions |
| ---------------------------------------------------------------- | --------: |
| Linear equations, inequalities, and systems                      |        20 |
| Polynomials, factoring, and quadratic equations                  |        24 |
| Exponents, radicals, and rational expressions                    |        20 |
| Algebraic functions, graphs, and modeling                        |        16 |
| Plane geometry: angles, triangles, polygons, and circles         |        24 |
| Coordinate geometry, transformations, similarity, and congruence |        16 |
| Solid geometry, surface area, volume, and measurement            |        14 |
| Trigonometry and triangle applications                           |        20 |
| Statistics, data interpretation, sampling, and study design      |        26 |
| Probability, counting, and conditional reasoning                 |        20 |
| **Total**                                                        |   **200** |

Cover Algebra I and II, geometry, and introductory trigonometry. Exclude calculus and dedicated
precalculus content. Ordinary function notation, graphs, and exponential growth remain part of
algebra. Mathematical modeling, quantitative reasoning, and multistep applications belong across
categories.

Use multiple-choice and integer responses. Trigonometry includes right triangles, special angles,
elevation and depression, and the laws of sines and cosines. Exclude limits, series, trigonometric
identity proofs, general trigonometric equations, and polar coordinates. Expect standard
special-angle values to be known or derived; supply needed nonstandard approximations.

### Mathematics image allocation

| Category                                                         | Image-dependent questions |
| ---------------------------------------------------------------- | ------------------------: |
| Linear equations, inequalities, and systems                      |                         0 |
| Polynomials, factoring, and quadratic equations                  |                         0 |
| Exponents, radicals, and rational expressions                    |                         0 |
| Algebraic functions, graphs, and modeling                        |                         4 |
| Plane geometry: angles, triangles, polygons, and circles         |                        10 |
| Coordinate geometry, transformations, similarity, and congruence |                         8 |
| Solid geometry, surface area, volume, and measurement            |                         4 |
| Trigonometry and triangle applications                           |                         6 |
| Statistics, data interpretation, sampling, and study design      |                         6 |
| Probability, counting, and conditional reasoning                 |                         2 |
| **Total**                                                        |                    **40** |

These allocations are included in the category totals above. The first three algebra categories are
text-only; image questions begin in Algebraic functions, graphs, and modeling.

## SKA-R — Reading and Language

| Category                                                                 | Questions |
| ------------------------------------------------------------------------ | --------: |
| Explicit meaning, central ideas, and accurate summaries                  |        24 |
| Inference, implications, and supporting evidence                         |        28 |
| Literary interpretation: characterization, theme, imagery, and structure |        20 |
| Argument, rhetoric, authorial purpose, and perspective                   |        22 |
| Comparing passages and synthesizing multiple sources                     |        20 |
| Vocabulary, definitions, word parts, and meaning in context              |        22 |
| Verbal analogies and relationships between words                         |        12 |
| Grammar, usage, and sentence structure                                   |        22 |
| Punctuation and sentence boundaries                                      |        14 |
| Revision: clarity, concision, organization, and transitions              |        16 |
| **Total**                                                                |   **200** |

Use literary, historical, scientific, and other informational texts. Include longer and more
demanding passages than EKA-R, passage sets with multiple questions, paired passages, and short
demanding excerpts. Require evidence to distinguish plausible interpretations. Assess complex
grammar, precise vocabulary, editing, and rhetoric alongside comprehension.

Verbal analogies include the form “A is to B as X is to ___.” Cover relationships such as
part–whole, cause–effect, function, degree, synonyms, and opposites, with one clearly supported
relationship and answer. Analogies are an explicit SKA addition, not a claim about current SAT or
ACT content.

## SKA-S — Science

| Category                                                               | Questions |
| ---------------------------------------------------------------------- | --------: |
| Biology: cells, biological molecules, metabolism, and organism systems |        18 |
| Biology: genetics, inheritance, evolution, and natural selection       |        18 |
| Biology: ecology, populations, and ecosystems                          |        14 |
| Chemistry: atomic structure, periodicity, bonding, and matter          |        18 |
| Chemistry: reactions, conservation, energy changes, acids, and bases   |        18 |
| Chemistry: quantities, solutions, gases, and chemical calculations     |        14 |
| Physics: motion, forces, momentum, and gravitation                     |        18 |
| Physics: work, energy, heat, and thermodynamics                        |        16 |
| Physics: waves, sound, light, electricity, and magnetism               |        16 |
| Earth science: geology, plate tectonics, rocks, and Earth's history    |        20 |
| Earth science: atmosphere, weather, climate, oceans, and water systems |        20 |
| Space science: the solar system, stars, and the universe               |        10 |
| **Total**                                                              |   **200** |

Allocate 50 questions each to biology, chemistry, physics, and Earth/space science. Embed
experimental design, measurement, uncertainty, data interpretation, scientific models, and
engineering reasoning throughout these categories. Physics should fit the agreed algebra and
trigonometry scope without calculus. Supply necessary constants and clearly state model assumptions.

## SKA-G — Geography and World Cultures

| Category                                                                               | Questions |
| -------------------------------------------------------------------------------------- | --------: |
| Geographic tools: coordinates, scale, direction, spatial data, and map interpretation  |        24 |
| World regions, countries, major cities, and geographic location                        |        24 |
| Physical geography: landforms, climate regions, biomes, and natural features           |        24 |
| Population, demographics, migration, and displacement                                  |        24 |
| World cultures: language, religion, cultural regions, and cultural diffusion           |        28 |
| Settlement, urbanization, land use, and infrastructure                                 |        24 |
| Resources, agriculture, industry, trade, and human–environment relationships           |        26 |
| Political geography: borders, territory, regional cooperation, and geographic conflict |        26 |
| **Total**                                                                              |   **200** |

Distribute regional coverage across Africa, Asia, Europe, the Americas, and Oceania. Recognize
variation within countries and regions when discussing cultures. Use factual, contextualized
questions about language, religion, migration, and cultural diffusion.

Geography emphasizes spatial distribution and human consequences. Science examines the physical
processes themselves: how terrain shapes settlement belongs here, while how that terrain formed
belongs primarily in Science. Include maps and other spatial images under the approved image plan,
using existing local image resources. This does not require new map-rendering capabilities.

## SKA-C — US Government and Civics

| Category                                                                     | Questions |
| ---------------------------------------------------------------------------- | --------: |
| Constitutional foundations, principles, and amendment processes              |        24 |
| Federalism and state, local, and tribal government                           |        22 |
| Congress, representation, and lawmaking                                      |        22 |
| The presidency, executive agencies, and public administration                |        20 |
| Courts, judicial review, and the legal process                               |        22 |
| Civil liberties, civil rights, due process, and equal protection             |        28 |
| Elections, voting, political parties, and electoral systems                  |        24 |
| Citizenship, civic participation, public opinion, and media                  |        18 |
| Public policy, government finance, and domestic and foreign responsibilities |        20 |
| **Total**                                                                    |   **200** |

Emphasize constitutional reasoning, institutional responsibilities, and applying rules to scenarios.
Use supplied excerpts from civic documents for interpretation. Civics assesses how government
operates; History examines how institutions and political developments emerged. Verify applicable
law and jurisdiction during authoring, and date context when a question depends on changing rules.

## SKA-E — Economics and Personal Finance

| Category                                                       | Questions |
| -------------------------------------------------------------- | --------: |
| Scarcity, opportunity cost, choices, and incentives            |        20 |
| Supply, demand, markets, and prices                            |        20 |
| Businesses, competition, production, and productivity          |        15 |
| Employment, inflation, growth, and economic performance        |        15 |
| Government's economic roles and fiscal and monetary policy     |        15 |
| International trade, comparative advantage, and exchange rates |        15 |
| Earning income, compensation, education, and career decisions  |        15 |
| Spending, budgeting, contracts, and consumer decisions         |        20 |
| Banking, saving, interest, and liquidity                       |        15 |
| Credit, borrowing, repayment, and debt                         |        20 |
| Investing, diversification, and long-term planning             |        15 |
| Insurance, financial risk, fraud, and consumer protection      |        15 |
| **Total**                                                      |   **200** |

Allocate 100 questions to economics and 100 to personal finance. Supply the rates, terms, tax
schedules, goals, and constraints needed for an objectively correct answer. Policy questions test
mechanisms and consequences under explicit assumptions. Include comparison of alternatives,
interpretation of purchasing power, total borrowing costs, and risk rather than repeated
definitions.

Calculating a percentage alone belongs in Mathematics; explaining its economic or financial
implications belongs here. Avoid dependence on memorizing current product terms or market prices.

## SKA-H — US and World History

| Category                                                                                            | Questions |
| --------------------------------------------------------------------------------------------------- | --------: |
| US: Indigenous societies, colonization, independence, and the early republic through 1815           |        20 |
| US: expansion, slavery, sectional conflict, Civil War, and Reconstruction, 1815–1877                |        20 |
| US: industrialization, immigration, reform, economic crisis, and wartime society, 1877–1945         |        20 |
| US: political, social, economic, and cultural developments since 1945                               |        20 |
| World: early societies, ancient civilizations, and classical societies through approximately 500 CE |        20 |
| World: societies, states, belief systems, and exchange, approximately 500–1450                      |        20 |
| World: expanding connections, empires, colonization, and intellectual change, 1450–1750             |        20 |
| World: revolutions, industrialization, nationalism, and imperialism, 1750–1914                      |        20 |
| World: wars, revolutions, decolonization, and global developments since 1914                        |        20 |
| US–world connections: migration, trade, diplomacy, conflict, and international influence            |        20 |
| **Total**                                                                                           |   **200** |

Retain one combined exam with 80 US-history questions, 100 world-history questions, and 20 questions
about their connections. Historical-source interpretation, chronology, causation, comparison, and
continuity/change belong throughout. Dates and names support historical understanding.

Set explicit regional allocations within world-history categories before drafting so European
history does not dominate by default. The connections category requires reasoning across US and
international developments. Assign overlapping periods and events by each question's primary focus.
Record a historical cutoff during authoring for categories extending to the present.

## SKA-D — Digital Literacy and Computing

| Category                                                                                  | Questions |
| ----------------------------------------------------------------------------------------- | --------: |
| Computer systems: hardware, software, operating systems, and files                        |        20 |
| Networks, the internet, and web technologies                                              |        20 |
| Data representation, storage, organization, and analysis                                  |        20 |
| Algorithms, decomposition, logic, and computational problem solving                       |        24 |
| Programming fundamentals: variables, conditions, loops, functions, and collections        |        28 |
| Program tracing, debugging, testing, and error diagnosis                                  |        18 |
| Cybersecurity, authentication, privacy, and safe computing                                |        20 |
| Digital productivity: documents, spreadsheets, collaboration, and accessibility           |        16 |
| Information literacy: search, source evaluation, misinformation, and AI-generated content |        18 |
| Computing and society: intellectual property, ethics, automation, and social effects      |        16 |
| **Total**                                                                                 |   **200** |

Use clearly defined pseudocode and vendor-neutral digital scenarios. Programming fundamentals assess
individual constructs; tracing and debugging assess how constructs interact in complete short
programs. Use explicit pseudocode semantics where indexing, division, or other conventions could
change the answer. This exam combines computing concepts with practical digital competence; it does
not require executing submitted programs or adding a coding grader.

## Exclusions and assessment limits

No separate arts, music, foreign-language, or health exam is planned. World-culture coverage does
not constitute foreign-language testing, and biological systems remain within Science.

Reading and Language assesses editing and analysis rather than extended essay production. Science
assesses laboratory reasoning rather than hands-on laboratory performance. Digital Literacy and
Computing assesses knowledge and reasoning rather than live application operation. Document these
limits in examination metadata; the graduation scenario does not establish credential validity or a
human passing threshold.

## Drafting and implementation workflow

1. Select an exam to author. No implementation order has been settled.
2. Confirm category-level details, regional or period allocations where needed, answer-format mix,
   and source materials. Keep the approved counts unless a change is explicitly agreed.
3. Draft original questions by category in batches of five for approval. Show any required images
   with the question, and present each in this order:

    ```text
    Question

    Answer choices (when applicable)

    Answer

    Worked explanation
    ```

4. Keep the exam JSON updated as drafting proceeds, following existing EKA conventions. Keep draft
   status identifiable until all questions and metadata are approved. Store passages as resources
   and associate them with the questions that require them. Store image files and resource
   references using the organization above; keep images and their approved questions together.
5. Review factual correctness, ambiguity, answer keys, source permissions, response instructions,
   and the category and authoring-classification allocations. Include relevant source references and
   limitations in metadata. Classroom datasets and scenarios must be identified as illustrative.
6. Use the shared format validator and formatting checks to verify the completed file. Follow the
   [code-checks policy](../../checks/README.md): automated suites verify system behavior; do not add
   exam-specific suites or duplicate answer keys in executable checks. Content-only drafting does
   not require rerunning system checks after each batch.
7. Finalize the approved version and update the project README's examination inventory. Real-model
   benchmark runs and Git/publication operations remain separately authorized actions.

Do not add new schema fields for authoring classifications or implement new administration,
visualization, or grading features as part of exam drafting. Resolve any needed capability change
separately before relying on it.

## Coverage references

These are planning references, not endorsements or permission to copy examination content. Recheck
relevant standards and sources when drafting each subject. The category allocations and 50/100/50
authoring targets above are Open Yardstick's design choices.

- [ACT mathematics coverage](https://www.act.org/content/act/en/products-and-services/the-act/test-preparation/description-of-math-test.html)
  and
  [ACT subject coverage](https://www.act.org/content/act/en/products-and-services/the-act/test-preparation/act-exam-sections-and-structure.html).
- [SAT Reading and Writing domains](https://satsuite.collegeboard.org/sat/whats-on-the-test/reading-writing).
- [NGSS topic arrangements, including high school](https://www.nextgenscience.org/overview-topics).
- [C3 Framework for Social Studies State Standards](https://www.socialstudies.org/sites/default/files/c3/C3-Framework-for-Social-Studies.pdf).
- [Council for Economic Education K–12 standards](https://www.councilforeconed.org/policy-advocacy/k-12-standards/).
- [CEE/Jump$tart National Standards for Personal Financial Education](https://www.jumpstart.org/education/national-standards/).
- [CSTA computing content framework](https://csteachers.org/pk12standards/about/defining-computer-science/).
