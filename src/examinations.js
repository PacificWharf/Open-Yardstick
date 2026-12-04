import { validateStandard } from './formats/standard-1.js'

const handlers = new Map([['standard-1', validateStandard]])

// Only saved-history readers opt into the previous nonempty-string level rule.
export const inspectExamination = (source, { allowLegacyLevel = false } = {}) => {
    let examination
    try {
        examination = JSON.parse(source)
    } catch {
        return {
            valid: false,
            errors: [
                {
                    path: '/',
                    message:
                        'Invalid JSON. Check syntax and save as UTF-8 without a byte-order mark.'
                }
            ]
        }
    }
    const handler = handlers.get(examination?.formatVersion)
    if (!handler)
        return {
            valid: false,
            errors: [
                {
                    path: '/formatVersion',
                    message: 'Unsupported or missing format identifier. Expected "standard-1".'
                }
            ]
        }
    const errors = handler(examination, { allowLegacyLevel })
    if (errors.length) return { valid: false, errors }
    const questions = Object.values(examination.questions)
    return {
        valid: true,
        errors: [],
        summary: {
            questionCount: questions.length,
            allCorrectPoints: questions.reduce(
                (total, question) => total + (question.scoring ?? examination.scoring).correct,
                0
            ),
            resourceCount: Object.keys(examination.resources ?? {}).length
        },
        examination
    }
}
