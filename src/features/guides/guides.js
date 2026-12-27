// The research guides. Plain advice that is true in most departments. Where
// departments differ, say so and send the student to their handbook.
// `next` replaces the line beside the sign-up button. `related` is a list of slugs to read next.
// `answer` is the whole guide in 40 to 65 words, because that is what search engines and AI assistants quote.
// `title` is for search results, when `name` is too long for one (about 60 letters with “ | FYPro”).
// Change `updated` here and in sitemap.xml when the words change. `sources` are works we opened or checked.
// A part is { id, title, text?, points?, table?: [head, ...rows], example?: { title, lines } }.

import { CHAPTER_GUIDES } from './chapterGuides.js'
import { QUESTION_GUIDES as FIRST_GUIDES } from './questions.js'

// In the order a student meets them, from the topic to the defence.
const ORDER = ['how-to-start', 'choosing-a-topic', 'statement-of-the-problem', 'chapter-two-literature-review', 'chapter-three-methodology', 'sample-size-yamane', 'chapter-four-results', 'chapter-five-conclusion', 'how-to-write-an-abstract', 'supervisor-corrections', 'defence-questions', 'using-ai']
export const QUESTION_GUIDES = [...FIRST_GUIDES, ...CHAPTER_GUIDES].sort((a, b) => ORDER.indexOf(a.slug) - ORDER.indexOf(b.slug))

const CHECK_HANDBOOK = 'Departments differ on chapter names, length and referencing. If your handbook or supervisor says something else, follow them.'

export const FACULTY_GUIDES = [
  {
    slug: 'social-and-management-sciences',
    name: 'How to write a final year project in social and management sciences',
    title: 'Social and management sciences project guide',
    published: '2026-12-22', updated: '2026-12-25',
    answer: 'Choose one relationship you can measure among people you can reach. Write Chapter One around a problem, compare earlier studies in Chapter Two, justify your design and sample in Chapter Three, answer each research question with a table in Chapter Four, and end with recommendations that come from your findings.',
    related: ['choosing-a-topic', 'sample-size-yamane', 'chapter-four-results'],
    who: 'Economics, accounting, business administration, mass communication, sociology, political science, psychology and education.',
    summary: 'Questionnaires, interviews and published figures: how to choose, how many people you need and which test to run.',
    note: CHECK_HANDBOOK,
    parts: [
      {
        id: 'topic', title: 'Choosing the topic',
        text: 'A good topic names what you are studying, who or where you are studying it, and something you can count or ask about.',
        points: [
          'Start from people or records you can reach. A topic about bank managers is hard if no bank will let you in.',
          'Pick one main relationship. “Effect of X on Y among Z” is enough for one project.',
          'Check that you can measure both X and Y. “Economic development” is hard to ask about in a questionnaire. “Monthly sales” is easier.',
          'Look for at least ten recent studies near your topic. If you find none, it may be too narrow. If one of them has the same topic and the same place, change yours.',
        ],
      },
      {
        id: 'introduction', title: 'Chapter One: Introduction',
        points: [
          'Background: go from the wide subject to your exact setting in a page or two.',
          'Statement of the problem: say what is wrong, who it affects and what earlier studies have not answered. Support it with a figure and its source.',
          'Aim and objectives: one aim, then three to five objectives that start with verbs you can check, such as “examine”, “compare” or “determine”.',
          'Research questions and hypotheses: each one should match an objective, in the same order.',
          'Scope and significance: the place, the people, the period, and who can use the result.',
        ],
      },
      {
        id: 'literature', title: 'Chapter Two: Literature review',
        points: [
          'Conceptual review: define your main terms and say which definition you are using.',
          'Theoretical review: choose one or two theories and explain how each one predicts your result. Naming a theory without using it is a common reason for corrections.',
          'Empirical review: group earlier studies by theme, not one paragraph for each author. Say where they agree, where they disagree and why.',
          'End with the gap: one paragraph on what has not been studied, which is what your project does.',
        ],
      },
      {
        id: 'methodology', title: 'Chapter Three: Methodology',
        points: [
          'Say your design and why it fits: a survey, a case study, or a study of published figures.',
          'Give the population as a number with its source, for example a staff list or a department register.',
          'Show how you got the sample size, then how you chose the people: simple random, stratified, purposive or convenience. Say the weakness of the one you used.',
          'Describe the questionnaire: sections, number of questions, and the scale.',
          'Validity: who checked the questions. Reliability: a pilot test with people outside your sample, often reported with Cronbach’s alpha. Many departments expect 0.7 or higher.',
          'Ethics: get permission from the organisation, tell people what the study is for, and do not collect names you do not need.',
        ],
        example: {
          title: 'Working out a sample size with the Yamane formula',
          lines: ['n = N ÷ (1 + N × e²)', 'N is the population and e is the margin of error, usually 0.05.', 'For 800 registered traders: n = 800 ÷ (1 + 800 × 0.0025) = 800 ÷ 3 = 266.7, so 267 people.', 'Share out more than 267 questionnaires, because some will not come back. Report how many you shared and how many you used.'],
        },
      },
      {
        id: 'results', title: 'Chapter Four: Results',
        text: 'Begin with a table of who answered, then take your research questions one after the other. Under each table, say in words what it shows. Then test the hypotheses.',
        table: [
          ['What you want to know', 'Test most students use'],
          ['Are two categories related, such as gender and choice of bank?', 'Chi-square test'],
          ['Do two groups have different averages?', 'Independent samples t-test'],
          ['Do three or more groups have different averages?', 'One-way ANOVA'],
          ['Do two numbers rise and fall together?', 'Correlation (Pearson, or Spearman for ranks)'],
          ['How much does one thing explain another?', 'Regression'],
        ],
        points: [
          'Write the decision rule before the result. At the 5% level, reject the null hypothesis when p is below 0.05.',
          'Do not write that something “was proved”. You found evidence for it, or you did not.',
          'A result that is not significant is still a result. Report it and discuss why.',
          'In the discussion, compare each finding with a study from Chapter Two.',
        ],
      },
      {
        id: 'conclusion', title: 'Chapter Five: Conclusion',
        points: [
          'Summary: what you set out to do, how, and what you found, in that order. No new material.',
          'Conclusion: answer the aim directly.',
          'Recommendations: each one must come from a finding and name who should act.',
          'Limitations and further study: be honest about what the sample cannot tell you.',
        ],
      },
      {
        id: 'data', title: 'Where to find Nigerian figures',
        points: [
          'National Bureau of Statistics: prices, labour, poverty, trade and household surveys.',
          'Central Bank of Nigeria: the Statistical Bulletin has long series on money, credit, exchange rates and output.',
          'Nigerian Exchange Group and company websites: annual reports of listed companies.',
          'World Bank Open Data: yearly figures you can compare across countries.',
          'Write down the date you downloaded each file. Published figures get revised.',
        ],
      },
      {
        id: 'panel', title: 'What the panel often asks',
        points: ['Why did you choose this topic?', 'How did you get your sample size, and why this sampling method?', 'How do you know the questionnaire measures what you say it measures?', 'What does your theory say, and did your result agree with it?', 'What does your study add to what we already know?'],
      },
    ],
  },
  {
    slug: 'computing',
    name: 'How to write a computer science final year project',
    published: '2026-12-22', updated: '2026-12-25',
    answer: 'Choose a problem that real people have, and that you can test a system with. Describe it in Chapter One, compare existing systems in Chapter Two, document requirements and design in Chapter Three, and spend most of Chapter Four on testing. Finish by saying which objectives you met and what the system cannot do.',
    related: ['choosing-a-topic', 'chapter-three-methodology', 'defence-questions'],
    who: 'Computer science, software engineering, information technology, cyber security and computer engineering.',
    summary: 'Building a system or training a model: what to document, which diagrams to draw and how to show that it works.',
    note: CHECK_HANDBOOK,
    parts: [
      {
        id: 'topic', title: 'Choosing the topic',
        text: 'Panels have seen many management systems. Yours is easier to defend when it solves a problem for people you can name, and when you can test it with them.',
        points: [
          'Pick a problem you have seen, such as a queue, a paper register or a slow approval.',
          'Compare two or three systems that already exist, and say what yours does that they do not.',
          'For a machine learning topic, find the dataset before you submit the topic. No data means no project.',
          'Keep the scope to what one person can finish. Three features that work are better than ten that do not.',
        ],
      },
      {
        id: 'introduction', title: 'Chapter One: Introduction',
        points: [
          'Statement of the problem: describe how things are done today and what goes wrong. Leave the technology out of this part.',
          'Aim: to design and build something for a named group of people.',
          'Objectives: collect the requirements, design the system, build it, then test it. Each one should lead to a part of a later chapter.',
          'Scope: say what the system will not do. This protects you at the defence.',
        ],
      },
      {
        id: 'literature', title: 'Chapter Two: Literature review',
        points: [
          'Explain the ideas your system depends on, such as encryption, recommendation or neural networks, with sources.',
          'Review related systems and papers. A table works well: author, what they built, method, result and weakness.',
          'Do not fill pages with the history of computers or of a programming language.',
          'End with the gap that your system fills.',
        ],
      },
      {
        id: 'methodology', title: 'Chapter Three: Analysis and design',
        points: [
          'Name your development method, such as Agile, Waterfall or prototyping, and describe what you really did in each stage.',
          'Say how you collected requirements: interviews, watching people work, or a short questionnaire.',
          'List functional requirements (what it does) and non-functional ones (speed, security, ease of use).',
          'Explain why you chose each tool. “I know it well and it has the library I need” is an honest reason. “It is the best” is not.',
          'For machine learning: where the data came from, how many records, how you cleaned it, and how you split it into training and test sets.',
        ],
        table: [
          ['Diagram', 'What it answers'],
          ['Use case diagram', 'Who uses the system, and for what?'],
          ['Activity diagram or flowchart', 'What are the steps in one process?'],
          ['Entity relationship diagram', 'What is stored, and how does it connect?'],
          ['Class diagram', 'How is the code organised?'],
          ['Architecture diagram', 'Which parts talk to each other?'],
        ],
      },
      {
        id: 'results', title: 'Chapter Four: Implementation and testing',
        text: 'Show the main screens with a sentence on each, then spend most of the chapter on testing. This is where many projects are thin.',
        points: [
          'Test cases: a table with the input, the expected result, what happened, and pass or fail. Include wrong inputs.',
          'Leave long code for the appendix. Show only the part you want to explain.',
          'Ask real users to try it and report what they said, including what went wrong.',
        ],
        example: {
          title: 'Two results students often read wrongly',
          lines: [
            'System Usability Scale: ten questions that give a score from 0 to 100. It is not a percentage. About 68 is usually taken as average.',
            'Accuracy: if 95 of 100 transactions are normal, a model that always says “normal” is 95% accurate and catches no fraud. Report precision, recall and the confusion matrix too.',
          ],
        },
      },
      {
        id: 'conclusion', title: 'Chapter Five: Conclusion',
        points: [
          'Take the objectives one by one and say whether each was met, and where the proof is.',
          'Name the limits: data you could not get, devices you did not test, features you left out.',
          'Suggest further work that someone could start from your code.',
        ],
      },
      {
        id: 'demo', title: 'Getting the demo ready',
        points: [
          'Run it on the laptop you will take, without the internet if you can.',
          'Put in realistic sample data before the day. An empty screen shows nothing.',
          'Record a short video of it working, in case something fails.',
          'Know every part of the code. If a tool or another person wrote some of it, learn it and follow your department’s rules on saying so.',
        ],
      },
      {
        id: 'panel', title: 'What the panel often asks',
        points: ['What does your system do that existing ones do not?', 'Why this language, this database or this algorithm?', 'How are passwords and personal data protected?', 'How did you test it, and with whom?', 'What happens if two people do this at the same time?'],
      },
    ],
  },
  {
    slug: 'science-and-engineering',
    name: 'How to write a science or engineering final year project',
    title: 'Science and engineering project guide',
    published: '2026-12-22', updated: '2026-12-25',
    answer: 'Confirm that the equipment works before you submit the topic. Change one or two things, keep the rest constant, and include a control. Repeat each test at least three times where you can. Record source, amounts, temperatures and standards in Chapter Three, and report averages with their standard deviation in Chapter Four.',
    related: ['choosing-a-topic', 'chapter-three-methodology', 'defence-questions'],
    who: 'Engineering, chemistry, physics, biology, microbiology, geology and agriculture.',
    summary: 'Laboratory work, field samples and designs: planning the experiment, keeping records and reporting results honestly.',
    note: CHECK_HANDBOOK,
    parts: [
      {
        id: 'topic', title: 'Choosing the topic',
        text: 'The question is usually not whether the topic is interesting. It is whether the equipment, materials and time exist.',
        points: [
          'Before you submit, list every machine and test you need, and ask the technologist whether each one works.',
          'Find out what outside laboratories charge for tests your department cannot do.',
          'Change one or two things at most, such as mix ratio and curing time, and keep the rest the same.',
          'Allow time for repeats. Something will break or go bad.',
        ],
      },
      {
        id: 'introduction', title: 'Chapter One: Introduction',
        points: [
          'Statement of the problem: what fails, costs too much or is not known, with a figure and its source.',
          'Aim and objectives: name what you will measure, for example “determine the compressive strength at 7, 14 and 28 days”.',
          'Justification: why this material, organism or location, and who gains from the answer.',
          'Scope: the ranges you tested and what you left out.',
        ],
      },
      {
        id: 'literature', title: 'Chapter Two: Literature review',
        points: [
          'Explain the principle behind the work, with the equations you will use and what each symbol means.',
          'Compare earlier results in a table: author, material, conditions and values. Give units.',
          'Say why their results differ. It is often the source of the sample, the method or the conditions.',
          'End with the condition, material or place nobody has tested.',
        ],
      },
      {
        id: 'methodology', title: 'Chapter Three: Materials and methods',
        text: 'Someone in another laboratory should be able to repeat your work from this chapter alone.',
        points: [
          'Materials: source, grade or purity, and where and when samples were collected. Use coordinates for field work.',
          'Equipment: name, model and how it was calibrated.',
          'Procedure: past tense, in the order you did it, with amounts, temperatures and times.',
          'Standards: name the standard you followed, such as ASTM, BS, ISO or NIS, with its number and year.',
          'Design: say what you changed, what you measured and what you kept constant. Include a control.',
          'Repeats: do each test at least three times where you can, and report the average with the standard deviation.',
          'Safety: protective equipment, how waste was handled, and ethical approval for work with people or animals.',
        ],
      },
      {
        id: 'results', title: 'Chapter Four: Results and discussion',
        points: [
          'Use a table for exact values and a graph for a trend. Do not show the same numbers in both.',
          'Label both axes with the quantity and unit. Put the thing you changed on the horizontal axis.',
          'After each figure say what it shows, why it happened, and how it compares with earlier work or the standard.',
          'Keep a strange result in and explain it. Removing it without saying so is falsifying data.',
          'To compare three or more groups use ANOVA, then a follow-up test such as Tukey to see which ones differ.',
        ],
        example: {
          title: 'Reporting a repeated test',
          lines: ['Three cubes failed at 24.1, 25.3 and 24.6 N/mm².', 'Average = 74.0 ÷ 3 = 24.7 N/mm².', 'Sample standard deviation = 0.6 N/mm².', 'Write it as 24.7 ± 0.6 N/mm² (n = 3). Do not write 24.6667, because the machine does not read that finely.'],
        },
      },
      {
        id: 'conclusion', title: 'Chapter Five: Conclusion',
        points: [
          'Answer each objective with a value, not only “it improved”.',
          'Say the conditions under which the result holds.',
          'Recommend what should be used, built or tested next, based on what you found.',
        ],
      },
      {
        id: 'records', title: 'Keeping records',
        points: [
          'Write readings in a notebook as you take them, with the date. Do not rely on loose paper.',
          'Take photographs of the set-up, samples and failures. You cannot go back for them.',
          'Keep the raw readings for the appendix. A panel may ask to see them.',
          'Save a second copy of everything somewhere other than your laptop.',
        ],
      },
      {
        id: 'panel', title: 'What the panel often asks',
        points: ['Why did you choose these ranges or ratios?', 'What was your control?', 'Which standard did you follow, and did your result meet it?', 'What are the main sources of error?', 'Can this be done outside the laboratory, and at what cost?'],
      },
    ],
  },
]

export const GUIDES = [...QUESTION_GUIDES, ...FACULTY_GUIDES]
