// The research guides. Plain advice that is true in most departments. Where
// departments differ, say so and send the student to their handbook.
// `next` replaces the line beside the sign-up button.
// A part is { id, title, text?, points?, table?: [head, ...rows], example?: { title, lines } }.

const CHECK_HANDBOOK = 'Departments differ on chapter names, length and referencing. If your handbook or supervisor says something else, follow them.'

export const GUIDES = [
  {
    slug: 'social-and-management-sciences',
    name: 'Social and management sciences',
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
    name: 'Computing',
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
    name: 'Science and engineering',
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
  {
    slug: 'supervisor-corrections',
    name: 'How to answer your supervisor’s corrections',
    who: 'Every department, at any chapter.',
    summary: 'What short comments like “expand this” usually mean, what to fix first, and how to send your chapter back so the same comments do not return.',
    note: 'Supervisors differ. If yours has told you how to submit corrections, or your department has a form for it, do it that way.',
    next: 'Paste your supervisor’s comments into FYPro and get a checklist beside your chapter. Your first two lists are free.',
    parts: [
      {
        id: 'start', title: 'Before you change anything',
        points: [
          'Save a copy of the version your supervisor marked, and do not edit it. Put the date in the file name. You will need it to show what changed.',
          'Read every comment once from beginning to end before you start. A comment on page 20 can change how you fix page 3.',
          'If the corrections were spoken, write them down the same day. Then send your supervisor a short list of what you understood, so mistakes are caught early.',
          'A long list of comments does not mean your work is bad. It tells you what to do next, which is more useful than silence.',
        ],
      },
      {
        id: 'list', title: 'Turn the comments into a list',
        text: 'Comments come from everywhere: pen on paper, WhatsApp, email, notes in Word. Put all of them in one list.',
        points: [
          'Give each correction its own line. “Reduce your background and cite recent authors” is two corrections.',
          'Copy their exact words, then write what you think it means beside them.',
          'Add the chapter and section. If a comment applies to the whole project, such as “check your tenses”, write “all chapters”.',
          'Mark the ones you do not understand. Ask about them together, in one message.',
        ],
      },
      {
        id: 'meaning', title: 'What common corrections usually mean',
        text: 'Short comments are hard to act on. These are the usual meanings, but the line they are written beside matters more than this table.',
        table: [
          ['They wrote', 'It usually means', 'What to do'],
          ['“Cite this” or “Source?”', 'You stated a fact without saying who found it.', 'Find a paper that says it, read that part and cite it. If you cannot find one, remove the claim or make it smaller.'],
          ['“Expand this”', 'You named a point and moved on.', 'Explain it, give an example or evidence, then say what it means for your own topic.'],
          ['“Too wordy” or “Summarise”', 'The point is there, but it is buried.', 'Keep the sentences that carry the argument. Cut repeated ideas and long definitions.'],
          ['“So what?” or “Relevance?”', 'The paragraph is not connected to your study.', 'Add a sentence that links it to your objectives. If you cannot write that sentence, cut the paragraph.'],
          ['“Not aligned”', 'Your objectives, questions, hypotheses or findings do not match each other.', 'Put them side by side in a table and make each row about the same thing.'],
          ['“Be critical”', 'You listed what authors said without comparing them.', 'Say where they agree, where they differ and why, and what they left out.'],
          ['“Justify”', 'You made a choice without giving a reason.', 'Say why you chose it and why the other option did not fit.'],
          ['“Recent sources”', 'Many of your papers are old.', 'Ask how many years back is acceptable. Keep the older papers that introduced a theory.'],
          ['“Recast”', 'The sentence is unclear or badly put together.', 'Say it aloud in simple words, then write that down.'],
        ],
      },
      {
        id: 'order', title: 'What to fix first',
        text: 'Start with the corrections that change other parts of the project. If you polish the grammar first, you may later delete the paragraph you polished.',
        points: [
          'First: the topic, the aim, the objectives and the research questions. Everything else follows from them.',
          'Second: the method, the population and the sample. If data collection has started, speak to your supervisor before you change any of these.',
          'Third: missing sections, weak arguments and claims without a source.',
          'Last: grammar, numbering, spacing and the reference list.',
          'After a big change, look for the same thing in other places. An objective may appear in Chapters One, Three, Four and Five, and in the abstract.',
        ],
      },
      {
        id: 'example', title: 'One correction, answered properly',
        text: 'The supervisor wrote “Why 150 respondents?” beside the sample size. Changing the number is not an answer. They want to see where it came from.',
        example: {
          title: 'Before and after',
          lines: [
            'Before: “A total of 150 respondents will be used for this study.”',
            'After: “The association’s register lists 240 traders. Using the Yamane formula with a 5% margin of error, the sample size is 240 ÷ (1 + 240 × 0.0025) = 150 traders.”',
            'The number stayed the same. The reason was what was missing. Only write a reason like this if it is really how you got the number. If it is not, work out the sample again.',
          ],
        },
      },
      {
        id: 'unclear', title: 'When you do not understand or do not agree',
        points: [
          'Do not guess, and do not leave it out quietly. A correction you skipped without saying so will usually come back.',
          'Ask a question they can answer in one line: “In 2.3, should I remove the second theory or explain how it applies?” is better than “I do not understand”.',
          'If you think a correction is wrong, show your reason and a source, then ask what they prefer. They may know something about your department that you do not.',
          'If two people ask for opposite things, such as a supervisor and a co-supervisor, tell both of them and ask which one to follow.',
          'If something cannot be done, such as data you can no longer collect, say so early and suggest writing it as a limitation.',
        ],
      },
      {
        id: 'record', title: 'Keep a record of what you changed',
        text: 'A table like this lets your supervisor check your work quickly. Send it with the chapter, even if nobody asked for it.',
        table: [
          ['Correction', 'What I did', 'Where'],
          ['Problem statement is too long', 'Cut it from two pages to one and kept the figure from the market association', '1.2, page 3'],
          ['Cite this', 'Added a source for the claim about weekly savings', '2.3, page 14'],
          ['Why 150 respondents?', 'Added the population and showed the calculation', '3.4, page 27'],
          ['Add a second theory', 'Not done yet. I have a question about it in my message', '2.2, page 11'],
        ],
      },
      {
        id: 'send', title: 'Sending it back',
        points: [
          'Go through your list once more and find each change in the new file. It is easy to tick something you only planned to do.',
          'Update the table of contents, page numbers, table numbers and reference list.',
          'Ask whether they want the changes highlighted or a clean copy.',
          'Name the file clearly, such as Chapter-Two-corrected-14-January, and not “final final”.',
          'If you hear nothing, send one polite reminder after the time they normally take.',
        ],
        example: {
          title: 'A message you can adapt',
          lines: [
            '“Good morning, ma. I have made the corrections to Chapter Two. The corrected chapter is attached, with a table showing what I changed and the page for each one.',
            'I have one question. In 2.2, should the second theory replace the first one or be added to it?',
            'Please let me know if I can go on to Chapter Three. Thank you, ma.”',
          ],
        },
      },
      {
        id: 'after-defence', title: 'Corrections after the defence',
        points: [
          'Ask a friend to write down what the panel says while you answer. You will not remember all of it.',
          'Find out the deadline, who has to approve the corrections and whether there is a form to sign, before you leave that day.',
          'Do exactly what the panel asked for. Do not rewrite parts they did not mention.',
          'Do not print or bind the final copies until the corrected version is approved.',
        ],
      },
    ],
  },
]
