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
    published: '2026-12-22', updated: '2027-01-01',
    answer: 'Choose one relationship you can measure among people you can reach. Write Chapter One around a problem, compare earlier studies in Chapter Two, justify your design and sample in Chapter Three, answer each research question with a table in Chapter Four, and end with recommendations that come from your findings.',
    related: ['choosing-a-topic', 'sample-size-yamane', 'chapter-four-results'],
    who: 'Economics, accounting, business administration, mass communication, sociology, political science and psychology.',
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
    published: '2026-12-22', updated: '2027-01-01',
    answer: 'Confirm that the equipment works before you submit the topic. Change one or two things, keep the rest constant, and include a control. Repeat each test at least three times where you can. Record source, amounts, temperatures and standards in Chapter Three, and report averages with their standard deviation in Chapter Four.',
    related: ['choosing-a-topic', 'chapter-three-methodology', 'defence-questions'],
    who: 'Engineering, chemistry, physics, biology, microbiology and geology.',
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
  {
    slug: 'education',
    name: 'How to write a final year project in education',
    title: 'Education project guide',
    published: '2027-01-01', updated: '2027-01-01',
    answer: 'Pick a classroom or school problem you can study with people you can reach. Decide early whether you are surveying opinions or testing a teaching method. Get the school’s permission, check your questionnaire or test before you use it, and make every recommendation follow from a result.',
    related: ['choosing-a-topic', 'sample-size-yamane', 'chapter-four-results'],
    who: 'Science, arts, social science, vocational and primary education, guidance and counselling, educational management and physical and health education.',
    summary: 'School surveys and classroom experiments: choosing a design, getting into schools, checking your instrument and reporting results.',
    note: CHECK_HANDBOOK,
    parts: [
      {
        id: 'topic', title: 'Choosing the topic',
        text: 'Teaching practice is a good place to look. Note what pupils struggle with and what teachers complain about.',
        points: [
          'Name the subject, the class level and the area, such as a local government area.',
          'A survey asks what teachers or students think or do. An experiment tests whether a teaching method changes a score. Choose one early, because they need different work.',
          'Check the school calendar. An experiment cannot run during examinations or holidays.',
        ],
      },
      {
        id: 'introduction', title: 'Chapter One: Introduction',
        points: [
          'Background: go from the aim of the subject in Nigerian schools to the problem in your setting.',
          'Statement of the problem: show the problem with something you can cite, such as a published examination report or earlier studies.',
          'Objectives, research questions and hypotheses should match one to one, in the same order.',
        ],
      },
      {
        id: 'literature', title: 'Chapter Two: Literature review',
        points: [
          'Define the teaching method or factor you are studying, and the outcome.',
          'Use a learning theory only if you can say how it predicts your result.',
          'Compare earlier studies by class level, subject and place, and say where they disagree.',
        ],
      },
      {
        id: 'methodology', title: 'Chapter Three: Methodology',
        points: [
          'Survey: give the population of teachers or students, the sample size and how you picked schools and people.',
          'Experiment: many projects use a quasi-experimental design with intact classes, a pre-test, a post-test and a control group. Say how you kept the two classes apart.',
          'Have your supervisor or other experts check the instrument. Report how you tested reliability, for example Cronbach’s alpha for rating scales or Kuder-Richardson 20 for right or wrong answers.',
          'Put lesson plans, the test and the marking scheme in the appendix.',
          'Get written permission from the school. Ask your department what consent you need for children.',
        ],
      },
      {
        id: 'results', title: 'Chapter Four: Results',
        text: 'Take the research questions one at a time, then test the hypotheses.',
        table: [
          ['What you want to know', 'What students often use'],
          ['What do respondents think?', 'Mean and standard deviation, with a stated cut-off'],
          ['Did the two groups differ after teaching?', 'Independent samples t-test'],
          ['Did they differ after allowing for the pre-test?', 'Analysis of covariance (ANCOVA)'],
          ['Are two categories related?', 'Chi-square test'],
        ],
        points: ['Say what each table means for teaching.', 'Report a result that is not significant as it is, and discuss why.'],
      },
      {
        id: 'conclusion', title: 'Chapter Five: Conclusion',
        points: [
          'Summarise the problem, the method and the findings without new material.',
          'Say what the findings mean for teachers, school heads or curriculum planners.',
          'Each recommendation should come from a finding and name who should act.',
        ],
      },
      {
        id: 'panel', title: 'What the panel often asks',
        points: ['Why this class level and these schools?', 'How did you validate your instrument?', 'What else could explain the difference between your groups?', 'How would a teacher use your result?'],
      },
    ],
  },
  {
    slug: 'health-sciences',
    name: 'How to write a final year project in nursing and health sciences',
    title: 'Nursing and health sciences project guide',
    published: '2027-01-01', updated: '2027-01-01',
    answer: 'Choose a question you can study without harming or exposing anyone. Get ethics approval before you collect any data, ask for consent, and leave out names. State how you chose participants and scored their answers, report what you found with tables, and claim no more than your design can show.',
    related: ['choosing-a-topic', 'sample-size-yamane', 'chapter-three-methodology'],
    who: 'Nursing, public health, medicine, dentistry, pharmacy, physiotherapy, anatomy, physiology and medical laboratory science.',
    summary: 'Surveys, hospital records and laboratory studies: ethics approval, consent, scoring and what your design can show.',
    note: CHECK_HANDBOOK,
    parts: [
      {
        id: 'topic', title: 'Choosing the topic',
        points: [
          'Start from something you saw on a posting, in a clinic or in your community.',
          'Check that you can reach the patients, staff, records or samples, and that the hospital allows it.',
          'Knowledge, attitude and practice surveys are common. Make yours specific, with one condition and one group.',
        ],
      },
      {
        id: 'introduction', title: 'Chapter One: Introduction',
        points: [
          'Say how big the health problem is, with a figure and its source, then narrow to your setting.',
          'Write specific objectives that each become a table in Chapter Four.',
        ],
      },
      {
        id: 'literature', title: 'Chapter Two: Literature review',
        points: [
          'Review recent studies from Nigeria and elsewhere, grouped by theme.',
          'If you use a model such as the Health Belief Model, link each part of it to your questions.',
          'Say what has not been studied in your setting.',
        ],
      },
      {
        id: 'methodology', title: 'Chapter Three: Methodology',
        points: [
          'Say the design: cross-sectional, case-control, cohort, experimental or record review.',
          'Give the population, the inclusion and exclusion rules, the sample size and how you chose people.',
          'If you score knowledge or practice, write the scoring and the cut-off for good and poor, and cite where it came from.',
          'Apply for ethics approval early. Ask which health research ethics committee your study needs, because approval can take weeks.',
          'Ask for informed consent, give people a number instead of a name, and keep the forms safely.',
          'Laboratory work: name each method and kit, how you stored samples and how you disposed of waste.',
        ],
      },
      {
        id: 'results', title: 'Chapter Four: Results',
        points: [
          'Start with who took part, then answer the objectives in order.',
          'Give numbers and percentages together, such as 42 (35.0%).',
          'A cross-sectional study can show that two things go together. It cannot show that one caused the other, so do not write that it did.',
          'Report missing answers and how many people declined.',
        ],
      },
      {
        id: 'conclusion', title: 'Chapter Five: Conclusion',
        points: [
          'Compare your main findings with earlier studies and explain differences.',
          'Recommendations should be something a nurse, a ward, a school or a health agency could do.',
          'Name the limits, such as one hospital, self-reported answers or a small sample.',
        ],
      },
      {
        id: 'data', title: 'Where to find health figures',
        points: [
          'Nigeria Demographic and Health Survey.',
          'Nigeria Centre for Disease Control and Prevention, for disease reports.',
          'World Health Organization, including the Global Health Observatory.',
          'Write the year of every figure, because health figures change.',
        ],
      },
      {
        id: 'panel', title: 'What the panel often asks',
        points: ['Who approved your study?', 'How did you get consent and protect identities?', 'How did you decide what counts as good knowledge?', 'What does this change for patient care?'],
      },
    ],
  },
  {
    slug: 'agriculture',
    name: 'How to write a final year project in agriculture',
    title: 'Agriculture project guide',
    published: '2027-01-01', updated: '2027-01-01',
    answer: 'Match your topic to the season, land, animals and money you have. For an experiment, fix the treatments, replicates and layout before you plant or stock. For a farmer survey, say how you picked farmers. Record every reading with its date, and test differences before you say one treatment is better.',
    related: ['choosing-a-topic', 'chapter-three-methodology', 'defence-questions'],
    who: 'Crop, soil and animal science, fisheries, forestry, agricultural extension and related courses.',
    summary: 'Field trials, feeding trials and farmer surveys: layout, replication, record keeping and honest results.',
    note: CHECK_HANDBOOK,
    parts: [
      {
        id: 'topic', title: 'Choosing the topic',
        points: [
          'Count the weeks. A crop or a feeding trial must finish, with time left to write.',
          'Price seeds, feed, animals, laboratory tests and transport before you submit the topic.',
          'Keep the number of treatments small enough to manage well.',
        ],
      },
      {
        id: 'introduction', title: 'Chapter One: Introduction',
        points: [
          'Say why the crop, animal or practice matters, with a figure and its source.',
          'State the problem farmers face and what your study will test.',
        ],
      },
      {
        id: 'literature', title: 'Chapter Two: Literature review',
        points: [
          'Review studies on the same crop or animal, and note the site, rate and result of each.',
          'Say why their results may not hold for your soil, climate or breed.',
        ],
      },
      {
        id: 'methodology', title: 'Chapter Three: Materials and methods',
        points: [
          'Describe the site: location, season, and soil or water properties you measured.',
          'Name the design, such as completely randomised or randomised complete block, with the number of treatments and replicates.',
          'Give the source and variety or breed, the rates, the spacing or stocking density and how you randomised.',
          'Say what you measured, how, how often and with what instrument.',
          'Farmer surveys: give the area, how you chose farmers and how you asked the questions.',
          'Treat animals humanely and follow your department’s rules on approval.',
        ],
      },
      {
        id: 'results', title: 'Chapter Four: Results and discussion',
        points: [
          'Give means for each treatment with the units.',
          'Use analysis of variance to test for differences, then a test such as LSD or Duncan’s to see which means differ.',
          'A higher average is not enough. Say whether the difference is significant.',
          'Report losses, such as dead animals or damaged plots, and how you handled them.',
        ],
      },
      {
        id: 'conclusion', title: 'Chapter Five: Conclusion',
        points: [
          'Say which treatment did best, under what conditions.',
          'Where you can, work out what it costs a farmer and what it brings in.',
          'Suggest what should be tested next, such as another season or site.',
        ],
      },
      {
        id: 'panel', title: 'What the panel often asks',
        points: ['Why these rates or treatments?', 'How many replicates, and how did you randomise?', 'What was your control?', 'Would a farmer gain by doing this?'],
      },
    ],
  },
  {
    slug: 'arts-and-humanities',
    name: 'How to write an arts or humanities final year project',
    title: 'Arts and humanities project guide',
    published: '2027-01-01', updated: '2027-01-01',
    answer: 'Choose a clear question about texts, events, language, belief or performance that you have sources for. Say which theory or approach you are using and why. Build each chapter around an argument, quote your evidence exactly, cite every source, and end by answering the question you asked.',
    related: ['choosing-a-topic', 'chapter-two-literature-review', 'defence-questions'],
    who: 'English, history, linguistics, philosophy, religious studies, theatre, music, fine arts and languages.',
    summary: 'Texts, archives, interviews and performances: framing a question, building an argument and using sources well.',
    note: CHECK_HANDBOOK,
    parts: [
      {
        id: 'topic', title: 'Choosing the topic',
        points: [
          'Turn a subject into a question. “Women in Nigerian drama” is a subject. How two named plays present widowhood is a question.',
          'Check that you can get the texts, records, speakers or performances.',
          'Limit it by author, period, place or language.',
        ],
      },
      {
        id: 'introduction', title: 'Chapter One: Introduction',
        points: [
          'Give the background a reader needs, then state the problem or question.',
          'Say your aim, your scope and why the study is worth doing.',
          'Explain terms that could be read in more than one way.',
        ],
      },
      {
        id: 'literature', title: 'Chapter Two: Literature review and framework',
        points: [
          'Group what others have argued, and say where you agree or differ.',
          'Choose a theory or approach that helps you read your material, and use it in the analysis chapters.',
        ],
      },
      {
        id: 'methodology', title: 'Method and sources',
        text: 'Some departments want a separate chapter for this and others put it in Chapter One.',
        points: [
          'Say which are your primary sources and why you chose them.',
          'Archives: give the collection and file number. Interviews: give the date and the person’s role, and ask before you name anyone.',
          'Language studies: say how you collected the data, from whom and how you transcribed it.',
          'Creative or performance work: keep a record of your process, because the panel will ask about choices.',
        ],
      },
      {
        id: 'results', title: 'Analysis chapters',
        points: [
          'Give each chapter one part of the argument, with a title that says what it is about.',
          'Quote the evidence, then explain what it shows. Do not retell the plot or list events without a point.',
          'Deal with evidence that goes against your view.',
        ],
      },
      {
        id: 'conclusion', title: 'Final chapter: Conclusion',
        points: [
          'Answer the question from Chapter One directly.',
          'Say what your reading adds and what it does not cover.',
          'Suggest a question someone could take up next.',
        ],
      },
      {
        id: 'panel', title: 'What the panel often asks',
        points: ['Why these texts or sources and not others?', 'What does your theory help you see?', 'How would someone who disagrees answer you?', 'What is new in your argument?'],
      },
    ],
  },
]

export const GUIDES = [...QUESTION_GUIDES, ...FACULTY_GUIDES]
