export const NUMERIC_TOKEN_MAX_LENGTH = 4096
export const NUMERIC_EXPONENT_MAX_MAGNITUDE = 10000
export const DEFAULT_FLOAT_ABSOLUTE_TOLERANCE = '1e-12'
export const DEFAULT_FLOAT_RELATIVE_TOLERANCE = '1e-12'

const absolute = (value) => (value < 0n ? -value : value)
const floatSyntax = /^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE]([+-]?[0-9]+))?$/

// Exact decimal quantities: coefficient * 10 ** exponent. Inputs have already passed syntax checks.
const decimal = (text) => {
    const [mantissa, exponent = '0'] = text.toLowerCase().split('e')
    const fractionLength = mantissa.includes('.') ? mantissa.length - mantissa.indexOf('.') - 1 : 0
    return {
        coefficient: BigInt(mantissa.replace('.', '')),
        exponent: Number(exponent) - fractionLength
    }
}
const atExponent = (value, exponent) => value.coefficient * 10n ** BigInt(value.exponent - exponent)
const compare = (left, right) => {
    const exponent = Math.min(left.exponent, right.exponent)
    return atExponent(left, exponent) - atExponent(right, exponent)
}
const decimalText = (value) => `${value.coefficient}e${value.exponent}`

export const floatAllowance = (answer) => {
    if (Object.hasOwn(answer, 'tolerance')) return String(answer.tolerance)
    const expected = decimal(String(answer.value))
    const relative = decimal(DEFAULT_FLOAT_RELATIVE_TOLERANCE)
    const scaled = {
        coefficient: absolute(expected.coefficient) * relative.coefficient,
        exponent: expected.exponent + relative.exponent
    }
    const floor = decimal(DEFAULT_FLOAT_ABSOLUTE_TOLERANCE)
    return decimalText(compare(scaled, floor) > 0n ? scaled : floor)
}

export const matchNumeric = (answer, input) => {
    if (input.length > NUMERIC_TOKEN_MAX_LENGTH) return { failure: 'numeric-token-limit' }
    if (answer.type === 'integer') {
        if (!/^[+-]?[0-9]+$/.test(input)) return { correct: false, reason: 'invalid-syntax' }
        const value = BigInt(input)
        if (absolute(value) > BigInt(Number.MAX_SAFE_INTEGER))
            return { correct: false, reason: 'out-of-range' }
        return {
            correct: value === BigInt(answer.value),
            reason: value === BigInt(answer.value) ? 'match' : 'mismatch'
        }
    }
    const syntax = floatSyntax.exec(input)
    if (!syntax) return { correct: false, reason: 'invalid-syntax' }
    if (
        syntax[1] !== undefined &&
        absolute(BigInt(syntax[1])) > BigInt(NUMERIC_EXPONENT_MAX_MAGNITUDE)
    )
        return { failure: 'numeric-exponent-limit' }
    if (!Number.isFinite(Number(input))) return { correct: false, reason: 'nonfinite' }
    const submitted = decimal(input)
    const expected = decimal(String(answer.value))
    const allowance = decimal(floatAllowance(answer))
    const exponent = Math.min(submitted.exponent, expected.exponent, allowance.exponent)
    const difference = absolute(atExponent(submitted, exponent) - atExponent(expected, exponent))
    const correct = difference <= atExponent(allowance, exponent)
    return { correct, reason: correct ? 'match' : 'mismatch' }
}
