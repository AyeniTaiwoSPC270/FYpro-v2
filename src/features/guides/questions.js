// Guides that answer one question students search for. Same shape as in guides.js.
// The running example (traders in Mushin market) is made up, and says so where it matters.
// Never put a made-up figure in an example as if it were real: leave a gap in square brackets.

export const yamane = (N, e) => Math.ceil(N / (1 + N * e * e) - 1e-9)

export const QUESTION_GUIDES = [
  {
    slug: 'defence-questions',
    name: 'Final year project defence questions and how to answer them',
    title: 'Final year project defence questions and answers',
    published: '2026-12-23', updated: '2026-12-25',
    answer: 'Panels usually ask why you chose the topic, what gap it fills, why you used that method, how you got your sample size, what your main finding is and what its limits are. Answer each one with a reason and a detail from your own work. If you do not know something, say so and explain how you would find out.',
    who: 'Every department, in the weeks before your defence.',
    summary: 'The questions panels often ask, what each one is really checking, and how to answer without memorising a script.',
    note: 'Panels differ. Ask someone who defended in your department last year how long it took, who sat on the panel and what they asked.',
    next: 'Practise with three AI examiners who question you on your own project. One practice defence is free.',
    related: ['chapter-four-results', 'chapter-three-methodology', 'how-to-write-an-abstract'],
    parts: [
      {
        id: 'how-it-goes', title: 'What usually happens',
        points: [
          'You present for a few minutes, often with slides, and then the panel asks questions.',
          'The panel is usually lecturers from your department, and there may be an external examiner who has never seen your work.',
          'They want to know three things: that you did the work yourself, that you understand your choices, and that your conclusion follows from your results.',
          'A hard question does not mean you are failing. Examiners often push further when an answer is good.',
        ],
      },
      {
        id: 'opening', title: '“Tell us about your project”',
        text: 'This is often first, and it sets the mood. Prepare it well enough to say in about a minute without reading. Cover the problem, what you did, what you found and why it matters.',
        example: {
          title: 'An opening for a made-up project',
          lines: [
            '“My project looks at mobile money and savings among traders in Mushin market. Traders handle cash every day, but it was not clear whether using mobile money changes how they save.',
            'I surveyed 150 registered traders and compared those who use mobile money with those who do not.',
            'The users saved more often, but they did not save larger amounts. So mobile money seems to help with the habit of saving, not with how much is saved.”',
          ],
        },
      },
      {
        id: 'topic', title: 'Questions about your topic and problem',
        table: [
          ['Question', 'What they are checking', 'How to answer'],
          ['Why did you choose this topic?', 'That there is a real problem behind it.', 'Name the problem and who has it. “I was interested in it” is not enough by itself.'],
          ['What is your research problem?', 'That you can say it simply.', 'Two sentences: what is wrong, and what was not known about it.'],
          ['What gap does your work fill?', 'That you read earlier studies.', 'Name one or two studies, say what they covered, then say what they left out.'],
          ['What is new about this?', 'That you did not copy an old project.', 'New can be small: a new place, group, method, material or period.'],
          ['Who will benefit from it?', 'That the work has a use.', 'Name a real group and what they could do with your result.'],
        ],
      },
      {
        id: 'literature', title: 'Questions about your literature review',
        table: [
          ['Question', 'What they are checking', 'How to answer'],
          ['Which theory guided your study?', 'That the theory is used, not only named.', 'Say what it claims, then how it explains your own result.'],
          ['Which earlier study is closest to yours?', 'That you read the papers you cited.', 'Know two or three papers well: who, where, how, and what they found.'],
          ['Does your result agree with earlier work?', 'That you compared.', 'Say yes or no, name the study, and give a likely reason if it differs.'],
        ],
        points: ['Open every paper in your reference list before the day. Being asked about a paper you never read is hard to recover from.'],
      },
      {
        id: 'method', title: 'Questions about your method',
        text: 'Expect the most questions here. For every choice, know the reason and the option you rejected.',
        table: [
          ['Question', 'What they are checking', 'How to answer'],
          ['Why this method and not another?', 'That it was a decision.', 'Link it to your objectives, then say why the other one did not fit.'],
          ['How did you get your sample size?', 'That the number was not guessed.', 'Give the population, where that number came from, and the formula.'],
          ['How did you choose the people?', 'That you know your sampling method and its weakness.', 'Describe what you did step by step, then admit the weakness.'],
          ['How do you know your questionnaire was reliable?', 'That you tested it.', 'Say who checked the questions, and give the pilot test result.'],
          ['What was your control?', 'That something else did not cause the result.', 'Say what you kept constant and what you compared against.'],
          ['How did you test the system?', 'That it works for more than your own demo.', 'Give the number of test cases, what failed, and what you fixed.'],
        ],
      },
      {
        id: 'results', title: 'Questions about your results and conclusion',
        table: [
          ['Question', 'What they are checking', 'How to answer'],
          ['What is your main finding?', 'That you know which result matters.', 'One sentence, with the number.'],
          ['Explain this table.', 'That you made it yourself.', 'Say what the rows and columns are, then the one thing it shows.'],
          ['What does this p-value mean?', 'That you understand the test you ran.', 'If it is below 0.05, a result like this would be unlikely if there were really no relationship. It does not prove a cause.'],
          ['What are the limitations?', 'That you are honest about the work.', 'Give two real ones and say how each could affect the result.'],
          ['What would you do differently?', 'That you learned from it.', 'Pick one change that would make the result stronger.'],
          ['What do you recommend?', 'That it comes from your findings.', 'Match each recommendation to a result you showed.'],
        ],
      },
      {
        id: 'example', title: 'One question, two answers',
        text: 'The examiner asks: “Why did you use 150 respondents?”',
        example: {
          title: 'The same student, before and after preparing',
          lines: [
            'Weak: “Because of time and money, sir.”',
            'Better: “The association’s register had 240 traders, sir. With the Yamane formula and a 5% margin of error, that gives 150. I then chose them from every section of the market so that one kind of trade did not dominate.”',
            'The better answer has a source, a method and a reason. It also ends, instead of going on until the student says something they cannot defend.',
          ],
        },
      },
      {
        id: 'stuck', title: 'When you do not know the answer',
        points: [
          'Take a breath. A few seconds of silence feels long to you, but not to them.',
          'If you did not understand, say: “Please, could you repeat the question, sir?” It is better than answering a different question.',
          'If you know part of it, answer that part and say where your knowledge stops.',
          'If you do not know, say: “I did not look at that in this study. I would check it by…” and give one sensible step.',
          'Do not invent a figure or a source. The next question will be about it.',
          'If the examiner is right about a mistake, thank them and say how you will correct it. Do not argue to save face.',
        ],
      },
      {
        id: 'prepare', title: 'The week before',
        points: [
          'Read your own project from the first page to the last. Write one question in the margin of every page.',
          'Practise aloud. An answer that is clear in your head can fall apart when you say it.',
          'Ask someone outside your department to question you. They will ask the simple things you stopped noticing.',
          'Prepare a one-page sheet: your objectives, method, sample size, main results with their numbers, and limitations.',
          'Bring a printed copy with the important tables marked, and your slides in two places.',
          'Learn points, not sentences. If you memorise a script, one interruption can make you lose your place.',
        ],
      },
    ],
  },
  {
    slug: 'statement-of-the-problem',
    name: 'How to write a statement of the problem, with examples',
    title: 'Statement of the problem, with three examples',
    published: '2026-12-23', updated: '2026-12-25',
    answer: 'A statement of the problem says what is wrong, who it affects, and what nobody has found out about it yet. Write it in four parts: how things should be, what is happening instead with a figure and its source, why that matters, and the gap your study will fill. Half a page to one page is common.',
    who: 'Every department, Chapter One.',
    summary: 'What to put in it, how it differs from the background, and three examples you can follow without copying.',
    note: 'Many departments want about half a page to one page. If your handbook gives a length or a format, follow it.',
    next: 'The AI Supervisor in FYPro reads your chapter and marks the lines that need work. Three checks are free.',
    related: ['choosing-a-topic', 'chapter-two-literature-review', 'chapter-three-methodology'],
    parts: [
      {
        id: 'what', title: 'What it is',
        text: 'The statement of the problem says what is wrong, for whom, and what nobody has found out about it yet. Everything after it exists to answer it. If a reader finishes it and still asks “so what is the problem?”, it is not ready.',
        table: [
          ['Background to the study', 'Statement of the problem'],
          ['Explains the subject and how it got here', 'Points to one thing that is wrong or unknown'],
          ['Starts wide and becomes narrow', 'Stays narrow from the first line'],
          ['A page or more', 'A few paragraphs'],
          ['Could introduce several projects', 'Could only introduce yours'],
        ],
      },
      {
        id: 'four-parts', title: 'The four things it needs',
        points: [
          'How things should be: one or two sentences on what is expected or normal.',
          'What is happening instead: the problem itself, with a figure and its source.',
          'Why it matters: who suffers and what happens if nothing changes.',
          'What is not known: what earlier studies covered, what they left out, and what your study will do about it.',
        ],
      },
      {
        id: 'social-example', title: 'Example: social and management sciences',
        text: 'These examples are made up to show the order. The square brackets are where your own figure and source go. Do not hand in a sentence that you have not checked.',
        example: {
          title: 'Mobile money and savings among market traders',
          lines: [
            'Regular savings help small traders to restock and to survive a bad month. Mobile money was expected to make saving easier, because small amounts can be put aside without going to a bank.',
            'Yet many traders still do not save regularly. [A figure on how many traders save, with its source.] Those who keep cash at home or in the shop risk losing it to theft, fire or daily spending.',
            'Earlier studies in Lagos looked at why traders start to use mobile money [sources]. They say little about what happens to savings afterwards. This study therefore compares the savings habits of traders in Mushin market who use mobile money with those who do not.',
          ],
        },
      },
      {
        id: 'computing-example', title: 'Example: computing',
        example: {
          title: 'A clinic appointment system',
          lines: [
            'Patients at a student clinic should be able to know when they will be seen. At present, names are written in a paper book and patients wait without knowing how long it will take.',
            '[How long patients waited during a week you observed, and how many left without being seen.] Staff also spend time searching the book, and a lost page means a lost record.',
            'Existing appointment systems [sources] expect a constant internet connection, which the clinic does not have. This project therefore designs a system that works offline and updates when the connection returns.',
          ],
        },
      },
      {
        id: 'engineering-example', title: 'Example: science and engineering',
        example: {
          title: 'Replacing part of the cement in concrete',
          lines: [
            'Cement is a large part of the cost of concrete, and its price affects how people build. [A price change over a stated period, with its source.] Some builders respond by using less cement than they should, which weakens the structure.',
            'Ash from farm waste has been used to replace part of the cement in earlier work [sources]. The results differ, because the ash came from different places and was burnt at different temperatures.',
            'No test was found on ash from [your location]. This study therefore measures the compressive strength of concrete with 0, 5, 10 and 15% ash at 7, 14 and 28 days.',
          ],
        },
        points: ['Only write “no test was found” after a real search. Keep a note of where you searched and the words you used, because a panel may ask.'],
      },
      {
        id: 'mistakes', title: 'Common mistakes',
        points: [
          'Writing “the problem is that there is no study on this topic”. A missing study is a gap. The problem is what goes wrong because nobody knows.',
          'Listing five problems. Choose the one your objectives answer.',
          'Making big claims with no source, such as “most Nigerians” or “it is well known that”.',
          'Repeating the background in other words.',
          'Putting your solution in as the problem: “the clinic has no mobile app” is not a problem. “Patients wait without knowing how long” is.',
          'Describing a problem your method cannot answer.',
        ],
      },
      {
        id: 'check', title: 'Check it before you send it',
        points: [
          'Can you say the problem in one sentence, without looking?',
          'Is there at least one figure or fact with a source?',
          'Does each objective answer part of this problem? Put them side by side and look.',
          'Would it still make sense with another person’s topic in it? If yes, it is too general.',
          'Have you opened every source you cited here?',
        ],
      },
    ],
  },
  {
    slug: 'sample-size-yamane',
    name: 'How to calculate your sample size with the Yamane formula',
    title: 'Yamane formula: how to calculate your sample size',
    published: '2026-12-23', updated: '2026-12-25',
    answer: 'The Yamane formula is n = N ÷ (1 + N × e²), where N is your population and e is the margin of error, usually 0.05. For a population of 800, n = 800 ÷ (1 + 800 × 0.0025) = 266.7, so you need 267 people. Always round up.',
    who: 'Anyone using a questionnaire with a known population.',
    summary: 'The formula, worked examples, a table of common answers, and how to defend the number when a panel asks.',
    note: 'Some departments want a different formula or a fixed number. Ask before you share out your questionnaire.',
    next: 'Paste your survey answers into FYPro and get the frequency table and the chart for Chapter Four.',
    related: ['chapter-three-methodology', 'chapter-four-results', 'defence-questions'],
    sources: [
      { name: 'Yamane, T. (1967). Statistics: An introductory analysis (2nd ed.). Harper and Row.' },
      { name: 'Cochran, W. G. (1977). Sampling techniques (3rd ed.). Wiley.' },
    ],
    parts: [
      {
        id: 'formula', title: 'The formula',
        example: {
          title: 'Yamane (1967)',
          lines: ['n = N ÷ (1 + N × e²)', 'n is the sample size, which is what you want to find.', 'N is the population: everybody your study is about.', 'e is the margin of error as a decimal. Most student projects use 5%, which is 0.05, so e² is 0.0025.', 'It assumes a 95% confidence level and that people are chosen at random. If you used convenience sampling, say so as a limitation.'],
        },
      },
      {
        id: 'worked', title: 'A worked example',
        example: {
          title: '800 registered traders, 5% margin of error',
          lines: ['Step 1: e² = 0.05 × 0.05 = 0.0025', 'Step 2: N × e² = 800 × 0.0025 = 2', 'Step 3: add 1, which gives 3', 'Step 4: 800 ÷ 3 = 266.7', 'Round up, because you cannot survey part of a person. The sample size is 267.'],
        },
      },
      {
        id: 'table', title: 'Common answers',
        text: 'Use this to check your own working, not to replace it. Your chapter should show the calculation. All answers are rounded up.',
        // Worked out by code, so a row can never disagree with the formula.
        table: [
          ['Population', 'Sample at 5%', 'Sample at 10%'],
          ...[100, 200, 300, 500, 800, 1000, 2000, 5000, 10000, 50000].map(N => [N.toLocaleString('en-GB'), String(yamane(N, 0.05)), String(yamane(N, 0.1))]),
        ],
        points: ['Notice that the sample stops growing much after a few thousand. With a 5% margin of error it never goes above 400.'],
      },
      {
        id: 'population', title: 'Where to get the population',
        points: [
          'It needs a source: a staff list, a department register, an association’s records or a published report. Write the source and the date.',
          'Count only the people your study is about. If you are studying 400 level students, the whole university is not your population.',
          'If the office will not give you a list, ask for the total only, and say who gave it to you.',
          'If you really cannot find the number, do not make one up. Use the method for an unknown population below.',
        ],
      },
      {
        id: 'groups', title: 'Sharing the sample between groups',
        text: 'If your population is in groups, such as departments or sections of a market, give each group its fair share: group size ÷ population × sample size.',
        table: [
          ['Section', 'Traders', 'Working', 'Sample'],
          ['Clothes', '400', '400 ÷ 800 × 267 = 133.5', '134'],
          ['Food', '240', '240 ÷ 800 × 267 = 80.1', '81'],
          ['Electronics', '160', '160 ÷ 800 × 267 = 53.4', '54'],
        ],
        points: ['Rounding up gives 269 here instead of 267. That is fine. Report the number you used.'],
      },
      {
        id: 'returns', title: 'Allow for questionnaires that do not come back',
        text: 'The formula gives the number you need back, not the number to share. Divide by the share you expect to return.',
        example: {
          title: 'If you expect 90% to come back',
          lines: ['267 ÷ 0.9 = 296.7, so share 297.', 'In Chapter Four, report how many you shared, how many came back and how many you could use.'],
        },
      },
      {
        id: 'unknown', title: 'If you do not know the population',
        text: 'Cochran’s formula does not need it. For a 95% confidence level and a 5% margin of error:',
        example: {
          title: 'Cochran',
          lines: ['n = (Z² × p × q) ÷ e²', 'Z is 1.96 for 95% confidence. p is 0.5 when you do not know the share to expect, and q is 1 − p.', 'n = (3.8416 × 0.5 × 0.5) ÷ 0.0025 = 384.16, so 385 people.'],
        },
      },
      {
        id: 'not-needed', title: 'When not to use it',
        points: [
          'Interviews: you stop when new people stop telling you new things, and you explain that.',
          'Laboratory work: you need a number of repeats, not respondents.',
          'Published figures: you say which years or companies you used and why.',
          'A very small population: if there are 60 staff, it is simpler to ask all of them. This is called a census.',
        ],
      },
      {
        id: 'write', title: 'How to write it in Chapter Three',
        example: {
          title: 'Wording you can adapt',
          lines: [
            '“The population of the study is the 800 traders on the market association’s register as at [date]. The sample size was determined using the formula by Yamane (1967) at a 5% margin of error: n = 800 ÷ (1 + 800(0.05)²) = 267.”',
            'Reference: Yamane, T. (1967). Statistics: An introductory analysis (2nd ed.). Harper and Row.',
          ],
        },
      },
      {
        id: 'panel', title: 'What the panel may ask',
        points: [
          'Where did you get the population figure?',
          'Why 5% and not 1% or 10%?',
          'How did you choose which people to ask?',
          'How many questionnaires came back, and what did you do about the rest?',
        ],
      },
    ],
  },
  {
    slug: 'chapter-three-methodology',
    name: 'How to write Chapter Three: research methodology',
    published: '2026-12-23', updated: '2026-12-25',
    answer: 'Chapter Three explains how you did the study, clearly enough for someone else to repeat it. The usual sections are research design, area of study, population, sample and sampling technique, instrument, validity and reliability, data collection, data analysis and ethics. Give a reason for each choice in the same paragraph.',
    who: 'Every department, with the differences for computing and laboratory work.',
    summary: 'The sections in order, what each one must answer, and how to give a reason for every choice.',
    note: 'Section names differ between departments. Use the ones in your handbook, and use this to decide what goes inside them.',
    next: 'The Methodology Advisor suggests a method for your topic and how to justify it. Three runs are free.',
    related: ['sample-size-yamane', 'chapter-two-literature-review', 'chapter-four-results'],
    parts: [
      {
        id: 'job', title: 'What this chapter has to do',
        text: 'Someone who has never met you should be able to repeat your study from this chapter. They should also understand why you did it that way.',
        points: [
          'Do not only say what you did. Give the reason for each choice in the same paragraph.',
          'In a proposal, write in the future tense: “questionnaires will be shared”. In the final project, change it to the past: “questionnaires were shared”.',
          'Write what really happened, even if it was not the plan. If you planned 267 responses and got 241, say so.',
        ],
      },
      {
        id: 'sections', title: 'The usual sections, in order',
        table: [
          ['Section', 'The question it answers'],
          ['Research design', 'What kind of study is this, and why does it fit?'],
          ['Area of study', 'Where was it done, and why there?'],
          ['Population', 'Who or what is the study about, and how many are there?'],
          ['Sample and sampling technique', 'How many did you use, and how did you choose them?'],
          ['Instrument', 'What did you collect the data with?'],
          ['Validity and reliability', 'How do you know the instrument works?'],
          ['Method of data collection', 'What did you do, step by step?'],
          ['Method of data analysis', 'What did you do with the data, and for which objective?'],
          ['Ethical considerations', 'How were people protected?'],
        ],
      },
      {
        id: 'design', title: 'Choosing the design',
        table: [
          ['Design', 'Use it when'],
          ['Descriptive survey', 'You want to know what many people do or think'],
          ['Correlational', 'You want to know if two things rise and fall together'],
          ['Case study', 'You want to understand one organisation or place closely'],
          ['Ex post facto', 'It has already happened, and you are using existing records'],
          ['Experimental', 'You can change one thing yourself and measure the effect'],
        ],
        example: {
          title: 'Naming a design is not enough',
          lines: [
            'Weak: “This study adopts a descriptive survey design.”',
            'Better: “This study adopts a descriptive survey design, because the objectives ask how traders save, and only the traders can say. An experiment was not suitable, since the researcher cannot decide who uses mobile money.”',
          ],
        },
      },
      {
        id: 'instrument', title: 'The questionnaire or interview guide',
        points: [
          'Say how many sections and questions it has, and the scale you used, such as strongly agree to strongly disagree.',
          'Every question should help to answer an objective. If it does not, remove it.',
          'Ask one thing at a time. “Is the app fast and easy to use?” is two questions.',
          'Validity: say who read the questions and what you changed after their comments.',
          'Reliability: try it on a few people who are not in your sample. Cronbach’s alpha is common for scale questions, and many departments expect 0.7 or higher.',
          'Put the full questionnaire in the appendix.',
        ],
      },
      {
        id: 'analysis', title: 'Matching the analysis to the objectives',
        text: 'This table is worth putting in your chapter. It shows the panel that nothing was collected without a reason. The project in it is made up.',
        table: [
          ['Objective', 'Data', 'Analysis'],
          ['Find out how often traders save', 'Section B, questions 5 to 8', 'Frequencies and percentages'],
          ['Compare users and non-users of mobile money', 'Section A question 4 with section B question 5', 'Chi-square test'],
          ['Find out what stops traders from saving', 'Section C, open question', 'Answers grouped into themes'],
        ],
        points: ['Name the software and version you used, and the significance level, which is usually 0.05.'],
      },
      {
        id: 'computing', title: 'If you are building a system',
        points: [
          'Say which development method you followed, such as waterfall, iterative or agile, and what you did in each stage.',
          'Explain how you found out what users need: who you asked, and what they said.',
          'List the functional and non-functional requirements, then the design diagrams.',
          'Give the tools and versions, with a reason for the main ones.',
          'Say how you tested it, and with whom. For a model, describe the data, how it was split and which measures you used.',
        ],
      },
      {
        id: 'laboratory', title: 'If you are doing laboratory or field work',
        points: [
          'The chapter is often called “Materials and Methods”.',
          'Give the source of the materials, the equipment with its model, and the standard you followed.',
          'Write amounts, temperatures and times. “Heated for some time” cannot be repeated.',
          'Say what you changed, what you measured, what you kept constant, and how many repeats you did.',
        ],
      },
      {
        id: 'mistakes', title: 'Common mistakes',
        points: [
          'Writing half a page on what a survey is. Define it in a sentence, then talk about your own study.',
          'A sample size with no calculation or source.',
          'Saying “random sampling” when you asked whoever was around. That is convenience sampling. It is allowed, but call it by its name.',
          'Listing a statistical test that never appears in Chapter Four.',
          'Copying a Chapter Three from an old project. The details will not match your work, and the panel asks about details.',
        ],
      },
      {
        id: 'check', title: 'Check it before you send it',
        points: [
          'Does every choice have a “because”?',
          'Does each objective have data and an analysis?',
          'Do the numbers here match the ones in Chapter Four?',
          'Is the tense the same all through?',
          'Could a classmate repeat your study without calling you?',
        ],
      },
    ],
  },
  {
    slug: 'supervisor-corrections',
    name: 'How to answer your supervisor’s corrections',
    published: '2026-12-23', updated: '2026-12-25',
    answer: 'Keep the marked version, then put every comment in one list, one correction to a line. Fix the topic, objectives and method first, missing sections and sources next, and grammar last. Ask about unclear comments in one message. Send the chapter back with a table of each correction, what you did and the page.',
    who: 'Every department, at any chapter.',
    summary: 'What short comments like “expand this” usually mean, what to fix first, and how to send your chapter back so the same comments do not return.',
    note: 'Supervisors differ. If yours has told you how to submit corrections, or your department has a form for it, do it that way.',
    next: 'Paste your supervisor’s comments into FYPro and get a checklist beside your chapter. Your first two lists are free.',
    related: ['statement-of-the-problem', 'chapter-three-methodology', 'defence-questions'],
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
