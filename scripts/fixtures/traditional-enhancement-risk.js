// Independent reference model for the enhancement-cache tests. The harness
// runs this script in the same VM context as the production solver and caches.
function mooncakeCacheTraditionalEnhancementRisk(key, value) {
    return mooncakeSetBoundedMapEntry(
        mooncakeTraditionalEnhancementRiskCache,
        key,
        value,
        MOONCAKE_TRADITIONAL_RISK_CACHE_LIMIT
    );
}

function mooncakeTraditionalRiskClamp(value, lower = 0, upper = 1) {
    return Math.max(lower, Math.min(upper, Number(value) || 0));
}

function mooncakeTraditionalRiskMatrixVector(matrix, vector) {
    return matrix.map(row => row.reduce((sum, value, index) => sum + value * vector[index], 0));
}

function mooncakeTraditionalRiskRowMatrix(vector, matrix) {
    const result = Array(matrix.length).fill(0);
    for (let row = 0; row < matrix.length; row++) {
        const value = vector[row];
        if (!value) continue;
        for (let column = 0; column < matrix.length; column++) result[column] += value * matrix[row][column];
    }
    return result;
}

function mooncakeTraditionalRiskMatrixMultiply(left, right) {
    const size = left.length;
    const result = Array.from({ length: size }, () => Array(size).fill(0));
    for (let row = 0; row < size; row++) {
        for (let middle = 0; middle < size; middle++) {
            const value = left[row][middle];
            if (!value) continue;
            for (let column = 0; column < size; column++) result[row][column] += value * right[middle][column];
        }
    }
    return result;
}

function mooncakeTraditionalRiskInvert(matrix) {
    const size = matrix.length;
    const augmented = matrix.map((row, index) => [
        ...row,
        ...Array.from({ length: size }, (_, column) => index === column ? 1 : 0)
    ]);
    for (let column = 0; column < size; column++) {
        let pivot = column;
        for (let row = column + 1; row < size; row++) {
            if (Math.abs(augmented[row][column]) > Math.abs(augmented[pivot][column])) pivot = row;
        }
        if (!Number.isFinite(augmented[pivot][column]) || Math.abs(augmented[pivot][column]) < 1e-14) return null;
        [augmented[column], augmented[pivot]] = [augmented[pivot], augmented[column]];
        const divisor = augmented[column][column];
        for (let index = 0; index < size * 2; index++) augmented[column][index] /= divisor;
        for (let row = 0; row < size; row++) {
            if (row === column) continue;
            const factor = augmented[row][column];
            if (!factor) continue;
            for (let index = 0; index < size * 2; index++) augmented[row][index] -= factor * augmented[column][index];
        }
    }
    return augmented.map(row => row.slice(size));
}

function mooncakeTraditionalRiskBuildSystem(transition) {
    return transition.map((row, rowIndex) => row.map((value, columnIndex) =>
        (rowIndex === columnIndex ? 1 : 0) - value
    ));
}

function mooncakeTraditionalRiskActionCdf(transition, actionCount) {
    const steps = Math.floor(Number(actionCount) || 0);
    if (steps <= 0) return 0;
    const size = transition.length;
    let row = Array(size).fill(0);
    row[0] = 1;
    let power = transition.map(source => source.slice());
    let remaining = steps;
    while (remaining > 0) {
        if (remaining % 2 === 1) row = mooncakeTraditionalRiskRowMatrix(row, power);
        remaining = Math.floor(remaining / 2);
        if (remaining > 0) power = mooncakeTraditionalRiskMatrixMultiply(power, power);
    }
    const survival = row.reduce((sum, value) => sum + value, 0);
    return mooncakeTraditionalRiskClamp(1 - survival);
}

function mooncakeTraditionalRiskFindActionQuantile(transition, probability) {
    const target = Number(probability);
    if (!(target > 0 && target < 1)) return null;
    let high = 1;
    while (mooncakeTraditionalRiskActionCdf(transition, high) + 1e-12 < target) {
        if (high > Number.MAX_SAFE_INTEGER / 2) return null;
        high *= 2;
    }
    let low = 0;
    while (low + 1 < high) {
        const middle = low + Math.floor((high - low) / 2);
        if (mooncakeTraditionalRiskActionCdf(transition, middle) + 1e-12 >= target) high = middle;
        else low = middle;
    }
    return high;
}

function mooncakeBuildTraditionalEnhancementRiskModel(itemHrid, targetLevel, protectAt, playerParams) {
    const itemLevel = Number(getBaseItemLevel(itemHrid));
    if (!(itemLevel > 0)) return null;
    const drinkMultiplier = Number(playerParams.drink_concentration_bonus)
        ? 1 + Number(playerParams.drink_concentration_bonus) / 100
        : 1;
    const effectiveLevel = (Number(playerParams.enhancing_level) || 0) +
        (playerParams.tea_enhancing ? 3 * drinkMultiplier : 0) +
        (playerParams.tea_super_enhancing ? 6 * drinkMultiplier : 0) +
        (playerParams.tea_ultra_enhancing ? 8 * drinkMultiplier : 0);
    const skillBonus = playerParams.champion_achievement ? 0.2 : 0;
    const laboratoryLevel = Number(playerParams.laboratory_level) || 0;
    const enhancerBonus = Number(playerParams.enhancer_bonus) || 0;
    const totalBonus = effectiveLevel >= itemLevel
        ? 1 + (0.05 * (effectiveLevel + laboratoryLevel - itemLevel) + enhancerBonus + skillBonus) / 100
        : 1 - 0.5 * (1 - effectiveLevel / itemLevel) + (0.05 * laboratoryLevel + enhancerBonus + skillBonus) / 100;
    const blessedEffect = playerParams.tea_blessed ? 0.01 * drinkMultiplier : 0;
    const size = targetLevel;
    const transition = Array.from({ length: size }, () => Array(size).fill(0));
    const protectionTransition = Array.from({ length: size }, () => Array(size).fill(0));
    const terminal = Array(size).fill(0);

    const addTransition = (source, destination, probability, usesProtection = false) => {
        if (!(probability > 0)) return;
        if (destination >= size) {
            terminal[source] += probability;
        } else {
            transition[source][destination] += probability;
            if (usesProtection) protectionTransition[source][destination] += probability;
        }
    };

    for (let level = 0; level < size; level++) {
        const successChance = Number(SUCCESS_RATE[level]) / 100 * totalBonus;
        if (!Number.isFinite(successChance) || successChance < 0 || successChance > 1 + 1e-10) return null;
        if (blessedEffect) {
            addTransition(level, Math.min(level + 2, 20), successChance * blessedEffect);
            addTransition(level, level + 1, successChance * (1 - blessedEffect));
        } else {
            addTransition(level, level + 1, successChance);
        }
        const failureDestination = level >= protectAt ? level - 1 : 0;
        addTransition(level, failureDestination, 1 - successChance, level >= protectAt);
        const rowTotal = terminal[level] + transition[level].reduce((sum, value) => sum + value, 0);
        if (Math.abs(rowTotal - 1) > 1e-8) return null;
    }
    return { transition, protectionTransition, terminal };
}

function mooncakeBuildTraditionalEnhancementRiskEntry(itemHrid, targetLevel, protectAt, overrideParams = null) {
    const target = Number(targetLevel);
    const protectionLevel = Number(protectAt);
    if (!itemHrid || String(itemHrid).endsWith('_refined') || !Number.isInteger(target) || target < 1 || target > 12 ||
        !Number.isInteger(protectionLevel) || protectionLevel < 1 || protectionLevel > target) {
        return null;
    }
    const playerParams = { ...getPlayerEnhanceParams(), ...(overrideParams || {}) };
    const itemLevel = Number(getBaseItemLevel(itemHrid));
    if (!(itemLevel > 0)) return null;
    const key = `traditional-risk:v1:${itemHrid}:${buildEnhancelateCacheKey(target, protectionLevel, itemLevel, playerParams)}`;
    const cached = mooncakeTraditionalEnhancementRiskCache.get(key);
    if (cached) {
        mooncakeTraditionalEnhancementRiskCache.delete(key);
        mooncakeTraditionalEnhancementRiskCache.set(key, cached);
        return cached;
    }

    const model = mooncakeBuildTraditionalEnhancementRiskModel(itemHrid, target, protectionLevel, playerParams);
    if (!model) return null;
    const fundamental = mooncakeTraditionalRiskInvert(mooncakeTraditionalRiskBuildSystem(model.transition));
    if (!fundamental) return null;
    const size = model.transition.length;
    const ones = Array(size).fill(1);
    const modelActionMean = mooncakeTraditionalRiskMatrixVector(fundamental, ones);
    const protectionReward = model.protectionTransition.map(row => row.reduce((sum, value) => sum + value, 0));
    const modelProtectionMean = mooncakeTraditionalRiskMatrixVector(fundamental, protectionReward);
    const standard = Enhancelate(itemHrid, target, protectionLevel, overrideParams);
    const standardActions = Number(standard?.actions);
    const standardProtections = Math.max(0, Number(standard?.protectCount) || 0);
    const meanTolerance = 1e-6 * Math.max(1, modelActionMean[0], modelProtectionMean[0]);
    if (!(standardActions > 0) || Math.abs(standardActions - modelActionMean[0]) > meanTolerance ||
        Math.abs(standardProtections - modelProtectionMean[0]) > meanTolerance) {
        return null;
    }

    // Retain the legacy P95 result for parity checks against released versions.
    const actionP95 = mooncakeTraditionalRiskFindActionQuantile(model.transition, 0.95);
    const risk = {
        itemHrid,
        targetLevel: target,
        protectAt: protectionLevel,
        completion: 'atLeastTarget',
        actions: {
            mean: modelActionMean[0],
            p95: actionP95
        },
        protections: {
            mean: modelProtectionMean[0]
        }
    };
    return mooncakeCacheTraditionalEnhancementRisk(key, { key, model, risk });
}
