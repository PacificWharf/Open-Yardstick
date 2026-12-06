import test, { describe } from 'node:test'
import assert from 'node:assert/strict'
import { validateStandard } from '../../src/formats/standard-1.js'

const examination = () => ({
    formatVersion: 'standard-1',
    id: 'example',
    version: 'revision A',
    metadata: { title: 'Example', description: 'Original validation fixture', level: 'elementary' },
    instructions: '',
    scoring: { correct: 1, incorrect: -0.25, skip: 0 },
    questions: { q: { question: 'What is one?', answer: { type: 'integer', value: 1 } } }
})

const rejects = (name, change, path) =>
    test(name, () => {
        const value = examination()
        change(value)
        const errors = validateStandard(value)
        assert.ok(
            errors.some((error) => error.path === path),
            JSON.stringify(errors)
        )
        assert.ok(
            errors.every((error) => typeof error.message === 'string' && error.message.length > 0)
        )
    })

describe('standard-1 format validation', () => {
    describe('Educational levels', () => {
        for (const level of ['elementary', 'secondary', 'undergraduate', 'postgraduate']) {
            test(`accepts and preserves ${level}`, () => {
                const value = examination()
                value.metadata.level = level
                const before = structuredClone(value)
                assert.deepEqual(validateStandard(value), [])
                assert.deepEqual(value, before)
            })
        }
        for (const level of [
            'foundational',
            'mixed',
            'basic',
            'US end of grade 5',
            'Elementary',
            ' elementary',
            'elementary ',
            '',
            null,
            1,
            true,
            [],
            {},
            undefined
        ]) {
            test(`rejects unsupported level ${JSON.stringify(level)}`, () => {
                const value = examination()
                value.metadata.level = level
                assert.deepEqual(validateStandard(value), [
                    {
                        path: '/metadata/level',
                        message:
                            'Expected one of: elementary, secondary, undergraduate, postgraduate.'
                    }
                ])
            })
        }
    })
    describe('Definition structure', () => {
        test('accepts a minimal definition without optional collections and preserves it', () => {
            const value = examination()
            const before = structuredClone(value)
            assert.deepEqual(validateStandard(value), [])
            assert.deepEqual(value, before)
        })

        for (const value of [null, [], 'exam', 1, false, undefined]) {
            test(`rejects a non-object definition: ${JSON.stringify(value)}`, () => {
                assert.deepEqual(validateStandard(value), [
                    { path: '/', message: 'Expected an object.' }
                ])
            })
        }
        for (const field of ['id', 'version', 'instructions', 'metadata', 'scoring', 'questions']) {
            rejects(
                `requires ${field}`,
                (value) => {
                    delete value[field]
                },
                `/${field}`
            )
        }
        for (const field of ['id', 'version']) {
            rejects(
                `rejects blank ${field}`,
                (value) => {
                    value[field] = ' \n '
                },
                `/${field}`
            )
        }
        for (const field of ['title', 'description', 'level']) {
            rejects(
                `requires metadata ${field}`,
                (value) => {
                    delete value.metadata[field]
                },
                `/metadata/${field}`
            )
            rejects(
                `rejects blank metadata ${field}`,
                (value) => {
                    value.metadata[field] = '\t'
                },
                `/metadata/${field}`
            )
        }
        rejects(
            'rejects unknown top-level properties with escaped diagnostic paths',
            (value) => {
                value['extra~/'] = true
            },
            '/extra~0~1'
        )
        rejects(
            'rejects null resources',
            (value) => {
                value.resources = null
            },
            '/resources'
        )
        rejects(
            'requires at least one question',
            (value) => {
                value.questions = {}
            },
            '/questions'
        )
        rejects(
            'rejects null question entries',
            (value) => {
                value.questions.q = null
            },
            '/questions/q'
        )
        rejects(
            'rejects unknown question properties',
            (value) => {
                value.questions.q.extra = true
            },
            '/questions/q/extra'
        )
        rejects(
            'requires question text',
            (value) => {
                delete value.questions.q.question
            },
            '/questions/q/question'
        )
        rejects(
            'rejects blank question text',
            (value) => {
                value.questions.q.question = ' '
            },
            '/questions/q/question'
        )
        rejects(
            'rejects non-string question instructions',
            (value) => {
                value.questions.q.instructions = null
            },
            '/questions/q/instructions'
        )
        rejects(
            'requires an answer object',
            (value) => {
                delete value.questions.q.answer
            },
            '/questions/q/answer'
        )
        rejects(
            'rejects unknown answer properties',
            (value) => {
                value.questions.q.answer.extra = true
            },
            '/questions/q/answer/extra'
        )
        rejects(
            'rejects unsupported answer types',
            (value) => {
                value.questions.q.answer.type = 'essay'
            },
            '/questions/q/answer/type'
        )
        rejects(
            'rejects choices attached to an absent answer',
            (value) => {
                delete value.questions.q.answer
                value.questions.q.choices = ['a', 'b']
            },
            '/questions/q/choices'
        )
        rejects(
            'rejects choices for integer answers',
            (value) => {
                value.questions.q.choices = ['a', 'b']
            },
            '/questions/q/choices'
        )
        rejects(
            'rejects tolerance for integer answers',
            (value) => {
                value.questions.q.answer.tolerance = 0
            },
            '/questions/q/answer/tolerance'
        )
    })
    describe('Optional question explanations', () => {
        test('preserves multiline reviewer text verbatim without interpreting it', () => {
            const value = examination()
            value.questions.q.explanation =
                '  First step.\r\nSecond step: <script>literal</script>\n '
            const before = structuredClone(value)
            assert.deepEqual(validateStandard(value), [])
            assert.deepEqual(value, before)
        })
        for (const invalid of [undefined, null, false, 42, [], {}, '', ' \r\n\t ']) {
            rejects(
                `rejects invalid explanation ${JSON.stringify(invalid)}`,
                (value) => {
                    value.questions.q.explanation = invalid
                },
                '/questions/q/explanation'
            )
        }
    })
    describe('Scoring rules', () => {
        for (const field of ['correct', 'incorrect', 'skip']) {
            for (const invalid of [undefined, '1', null, Infinity, NaN]) {
                rejects(
                    `rejects ${field} points set to ${typeof invalid === 'string' ? JSON.stringify(invalid) : String(invalid)}`,
                    (value) => {
                        value.scoring[field] = invalid
                    },
                    `/scoring/${field}`
                )
            }
        }
        rejects(
            'rejects unknown scoring properties',
            (value) => {
                value.scoring.extra = 0
            },
            '/scoring/extra'
        )
        rejects(
            'rejects null question scoring override',
            (value) => {
                value.questions.q.scoring = null
            },
            '/questions/q/scoring'
        )
        rejects(
            'requires complete scoring overrides',
            (value) => {
                value.questions.q.scoring = { correct: 2 }
            },
            '/questions/q/scoring/incorrect'
        )
        rejects(
            'rejects possible score overflow',
            (value) => {
                value.scoring.correct = Number.MAX_VALUE
                value.questions.second = structuredClone(value.questions.q)
            },
            '/scoring'
        )

        test('accepts fractional, negative, and zero scoring including complete overrides', () => {
            const value = examination()
            value.scoring = { correct: -2.5, incorrect: 0, skip: 3.5 }
            value.questions.q.scoring = { correct: 0, incorrect: -4.25, skip: 1.5 }
            assert.deepEqual(validateStandard(value), [])
        })
    })
    describe('Resources and references', () => {
        rejects(
            'rejects non-object resource entries',
            (value) => {
                value.resources = { r: null }
            },
            '/resources/r'
        )
        rejects(
            'rejects unsupported resource types',
            (value) => {
                value.resources = { r: { type: 'audio', value: '' } }
            },
            '/resources/r/type'
        )
        rejects(
            'requires textual resource values',
            (value) => {
                value.resources = { r: { type: 'text', value: 1 } }
            },
            '/resources/r/value'
        )
        rejects(
            'rejects unknown resource properties',
            (value) => {
                value.resources = { r: { type: 'text', value: '', url: 'unused' } }
            },
            '/resources/r/url'
        )
        rejects(
            'requires resource references to be an array',
            (value) => {
                value.questions.q.resources = null
            },
            '/questions/q/resources'
        )
        rejects(
            'requires string resource references',
            (value) => {
                value.questions.q.resources = [1]
            },
            '/questions/q/resources/0'
        )
        rejects(
            'rejects references when resource collection is null',
            (value) => {
                value.resources = null
                value.questions.q.resources = ['r']
            },
            '/questions/q/resources/0'
        )
        rejects(
            'rejects missing resource references',
            (value) => {
                value.questions.q.resources = ['r']
            },
            '/questions/q/resources/0'
        )
        rejects(
            'does not resolve inherited resource names',
            (value) => {
                value.questions.q.resources = ['toString']
            },
            '/questions/q/resources/0'
        )

        test('accepts opaque IDs, repeated references, empty text, and optional metadata', () => {
            const value = examination()
            value.id = ' exam '
            value.metadata.author = 'Original fixture author'
            value.resources = JSON.parse('{"__proto__":{"type":"text","value":""}}')
            value.questions.q.instructions = ''
            value.questions.q.resources = ['__proto__', '__proto__']
            value.questions = { '': value.questions.q, 'a~/b': structuredClone(value.questions.q) }
            assert.deepEqual(validateStandard(value), [])
            assert.equal(value.id, ' exam ')
        })
    })
    describe('Integer answer definitions', () => {
        for (const number of [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, -0]) {
            test(`accepts safe integer boundary ${number}`, () => {
                const value = examination()
                value.questions.q.answer.value = number
                assert.deepEqual(validateStandard(value), [])
            })
        }
        for (const number of [
            Number.MAX_SAFE_INTEGER + 1,
            Number.MIN_SAFE_INTEGER - 1,
            1.5,
            '1',
            Infinity
        ]) {
            rejects(
                `rejects an integer answer value of ${typeof number === 'string' ? JSON.stringify(number) : String(number)}`,
                (value) => {
                    value.questions.q.answer.value = number
                },
                '/questions/q/answer/value'
            )
        }
    })
    describe('Float answer definitions', () => {
        for (const tolerance of [undefined, 0, 0.01]) {
            test(
                tolerance === undefined
                    ? 'accepts a float answer when tolerance is omitted'
                    : `accepts a float answer with absolute tolerance ${tolerance}`,
                () => {
                    const value = examination()
                    value.questions.q.answer = { type: 'float', value: 1.75 }
                    if (tolerance !== undefined) value.questions.q.answer.tolerance = tolerance
                    assert.deepEqual(validateStandard(value), [])
                }
            )
        }
        for (const tolerance of [-1, Infinity, '0.1', null]) {
            rejects(
                `rejects a float tolerance of ${typeof tolerance === 'string' ? JSON.stringify(tolerance) : String(tolerance)}`,
                (value) => {
                    value.questions.q.answer = { type: 'float', value: 1, tolerance }
                },
                '/questions/q/answer/tolerance'
            )
        }
        rejects(
            'rejects a float answer whose expected value is infinite',
            (value) => {
                value.questions.q.answer = { type: 'float', value: Infinity }
            },
            '/questions/q/answer/value'
        )
    })
    describe('Pattern answer definitions', () => {
        for (const pattern of ['', '(?i:gray|grey)', 'a|b', '^one$', '\\(']) {
            test(`accepts compilable pattern ${JSON.stringify(pattern)}`, () => {
                const value = examination()
                value.questions.q.answer = { type: 'pattern', value: pattern }
                assert.deepEqual(validateStandard(value), [])
            })
        }
        rejects(
            'rejects invalid pattern syntax',
            (value) => {
                value.questions.q.answer = { type: 'pattern', value: '[' }
            },
            '/questions/q/answer/value'
        )
        rejects(
            'rejects non-string patterns',
            (value) => {
                value.questions.q.answer = { type: 'pattern', value: 1 }
            },
            '/questions/q/answer/value'
        )
        rejects(
            'rejects external pattern flags',
            (value) => {
                value.questions.q.answer = { type: 'pattern', value: 'a', flags: 'i' }
            },
            '/questions/q/answer/flags'
        )
    })
    describe('Multiple-choice answer definitions', () => {
        test('accepts distinct case-sensitive choices in authored order', () => {
            const value = examination()
            value.questions.q.answer = { type: 'choice', value: 'A' }
            value.questions.q.choices = ['a', 'A', ' A ']
            assert.deepEqual(validateStandard(value), [])
            assert.deepEqual(value.questions.q.choices, ['a', 'A', ' A '])
        })
        for (const choices of [
            undefined,
            [],
            ['a'],
            ['a', 'a'],
            ['a', 'b', 'b'],
            ['a', ' '],
            ['a', 2],
            ['b', 'c']
        ]) {
            test(`rejects invalid choices ${JSON.stringify(choices)}`, () => {
                const value = examination()
                value.questions.q.answer = { type: 'choice', value: 'a' }
                if (choices !== undefined) value.questions.q.choices = choices
                const errors = validateStandard(value)
                assert.ok(
                    errors.some(
                        (error) =>
                            error.path.startsWith('/questions/q/choices') ||
                            error.path === '/questions/q/answer/value'
                    ),
                    JSON.stringify(errors)
                )
            })
        }
    })
})

describe('standard-1 descriptive metadata', () => {
    for (const field of ['source', 'answerPolicy', 'coverage', 'questionGuide', 'extra~/']) {
        rejects(
            `rejects unspecified metadata ${field}`,
            (value) => {
                value.metadata[field] = 'unused'
            },
            `/metadata/${field.replaceAll('~', '~0').replaceAll('/', '~1')}`
        )
    }
    for (const language of [
        'en',
        'en-US',
        'EN-us',
        'es',
        'fr-CA',
        'zh-Hant-TW',
        'sr-Latn',
        'ar',
        'eo',
        'mul',
        'zxx'
    ]) {
        test(`accepts language tag ${language} without rewriting it`, () => {
            const value = examination()
            value.metadata.language = language
            assert.deepEqual(validateStandard(value), [])
            assert.equal(value.metadata.language, language)
        })
    }
    for (const language of [
        null,
        7,
        [],
        ['en'],
        '',
        ' ',
        'en_US',
        ' en-US ',
        'English',
        'zz',
        'zzz',
        'und',
        'x-private',
        'en-US-US'
    ]) {
        rejects(
            `rejects language ${JSON.stringify(language)}`,
            (value) => {
                value.metadata.language = language
            },
            '/metadata/language'
        )
    }
    for (const author of [null, 1, [], {}, '', '  ']) {
        rejects(
            `rejects author ${JSON.stringify(author)}`,
            (value) => {
                value.metadata.author = author
            },
            '/metadata/author'
        )
    }
    for (const field of ['references', 'limitations', 'categories']) {
        for (const invalid of [null, {}, 'text', 1]) {
            rejects(
                `rejects non-array ${field}: ${JSON.stringify(invalid)}`,
                (value) => {
                    value.metadata[field] = invalid
                },
                `/metadata/${field}`
            )
        }
    }
    for (const invalid of [null, 3, '', '  ']) {
        rejects(
            `rejects limitation entry ${JSON.stringify(invalid)}`,
            (value) => {
                value.metadata.limitations = [invalid]
            },
            '/metadata/limitations/0'
        )
    }
    for (const invalid of [null, 'reference', []]) {
        rejects(
            `rejects reference entry ${JSON.stringify(invalid)}`,
            (value) => {
                value.metadata.references = [invalid]
            },
            '/metadata/references/0'
        )
    }
    for (const [field, invalid] of [
        ['title', undefined],
        ['title', ''],
        ['title', 2],
        ['url', undefined],
        ['url', null],
        ['url', ''],
        ['url', '/relative'],
        ['url', 'https://'],
        ['url', 'ftp://example.com'],
        ['url', 'javascript:alert(1)'],
        ['url', 'https://user@example.com'],
        ['url', 'https://:password@example.com'],
        ['url', 'https://example.com/path with spaces'],
        ['url', 'https://example.com/\n'],
        ['url', ' https://example.com'],
        ['url', 'https:example.com'],
        ['note', ''],
        ['note', null],
        ['extra', true]
    ]) {
        rejects(
            `rejects reference ${field}: ${JSON.stringify(invalid)}`,
            (value) => {
                const reference = { title: 'Source', url: 'https://example.com/' }
                reference[field] = invalid
                value.metadata.references = [reference]
            },
            `/metadata/references/0/${field}`
        )
    }
    test('accepts optional descriptive fields and empty collections without changing them', () => {
        const value = examination()
        Object.assign(value.metadata, {
            author: ' Team ',
            limitations: ['A limitation'],
            references: [
                {
                    title: 'Coverage source',
                    url: 'https://example.com/reference?edition=1#part',
                    note: 'Coverage only'
                },
                { title: 'Another reference', url: 'http://example.org/' }
            ],
            categories: []
        })
        const before = structuredClone(value)
        assert.deepEqual(validateStandard(value), [])
        assert.deepEqual(value, before)
        value.metadata.references = []
        value.metadata.limitations = []
        assert.deepEqual(validateStandard(value), [])
    })
    for (const invalid of [null, [], 'category']) {
        rejects(
            `rejects category entry ${JSON.stringify(invalid)}`,
            (value) => {
                value.metadata.categories = [invalid]
            },
            '/metadata/categories/0'
        )
    }
    for (const [field, invalid] of [
        ['name', undefined],
        ['name', 1],
        ['name', ''],
        ['name', '  '],
        ['name', 'Uncategorized'],
        ['name', ' UNCATEGORIZED '],
        ['description', ''],
        ['description', null],
        ['questionIds', undefined],
        ['questionIds', null],
        ['questionIds', 'q'],
        ['questionIds', []],
        ['extra', true]
    ]) {
        rejects(
            `rejects category ${field}: ${JSON.stringify(invalid)}`,
            (value) => {
                const category = { name: 'Basics', questionIds: ['q'] }
                category[field] = invalid
                value.metadata.categories = [category]
            },
            `/metadata/categories/0/${field}`
        )
    }
    for (const id of ['missing', 'Q', 'toString', null, 1]) {
        rejects(
            `rejects unresolved category ID ${JSON.stringify(id)}`,
            (value) => {
                value.metadata.categories = [{ name: 'Basics', questionIds: [id] }]
            },
            '/metadata/categories/0/questionIds/0'
        )
    }
    rejects(
        'rejects category IDs when questions is null',
        (value) => {
            value.questions = null
            value.metadata.categories = [{ name: 'Basics', questionIds: ['q'] }]
        },
        '/metadata/categories/0/questionIds/0'
    )
    rejects(
        'rejects an ID repeated inside one category',
        (value) => {
            value.metadata.categories = [{ name: 'Basics', questionIds: ['q', 'q'] }]
        },
        '/metadata/categories/0/questionIds/1'
    )
    rejects(
        'rejects an ID assigned to two categories',
        (value) => {
            value.metadata.categories = [
                { name: 'Basics', questionIds: ['q'] },
                { name: 'Other', questionIds: ['q'] }
            ]
        },
        '/metadata/categories/1/questionIds/0'
    )
    for (const name of ['Basics', ' basics ']) {
        rejects(
            `rejects duplicate category name ${JSON.stringify(name)}`,
            (value) => {
                value.questions.second = structuredClone(value.questions.q)
                value.metadata.categories = [
                    { name: 'Basics', questionIds: ['q'] },
                    { name, questionIds: ['second'] }
                ]
            },
            '/metadata/categories/1/name'
        )
    }
    test('allows partial category assignment and exact opaque own question IDs', () => {
        const value = examination()
        const question = value.questions.q
        value.questions = Object.fromEntries(
            ['', '__proto__', 'toString', 'a~/b', 'q', 'Q', 'unassigned'].map((id) => [
                id,
                structuredClone(question)
            ])
        )
        value.metadata.categories = [
            {
                name: 'Basics',
                description: 'First group',
                questionIds: ['', '__proto__', 'toString']
            },
            { name: 'Other', questionIds: ['a~/b', 'q', 'Q'] }
        ]
        const before = structuredClone(value)
        assert.deepEqual(validateStandard(value), [])
        assert.deepEqual(value, before)
        assert.ok(
            !value.metadata.categories.some((category) =>
                category.questionIds.includes('unassigned')
            )
        )
    })
})
