/**
 * Builds a command from its change and its inverse, both plain score mutations.
 * The inverse of the inverse is the change itself, so one pair serves both directions.
 */
export function command(label, forward, reverse) {
    return {
        label,
        apply(score) {
            forward(score);
            return command(label, reverse, forward);
        },
    };
}
