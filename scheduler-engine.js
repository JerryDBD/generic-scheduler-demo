(() => {
  function cloneCounts(counts = {}) {
    return Object.fromEntries(Object.entries(counts).map(([key, value]) => [key, Number(value || 0)]));
  }

  function cloneTargets(targets = {}) {
    return Object.fromEntries(Object.entries(targets).map(([key, value]) => [key, Number(value || 0)]));
  }

  function chooseByPriority({
    candidates,
    preferredOrder = [],
    whiteCounts,
    whiteTargets,
    extraCounts,
    isOverTargetAllowed = true,
    respectWhiteTargets = true,
    preferredGroupSize = 1,
  }) {
    const list = (candidates || []).filter(Boolean);
    if (!list.length) return '';
    const underTarget = respectWhiteTargets
      ? list.filter((id) => (whiteCounts[id] || 0) < (whiteTargets[id] || 0))
      : [];
    const pool = underTarget.length ? underTarget : (isOverTargetAllowed ? list : []);
    if (!pool.length) return '';
    return [...pool].sort((a, b) => {
      const rawPreferredA = preferredOrder.includes(a) ? preferredOrder.indexOf(a) : 999;
      const rawPreferredB = preferredOrder.includes(b) ? preferredOrder.indexOf(b) : 999;
      const preferredA = rawPreferredA < preferredGroupSize ? 0 : rawPreferredA;
      const preferredB = rawPreferredB < preferredGroupSize ? 0 : rawPreferredB;
      if (preferredA !== preferredB) return preferredA - preferredB;
      const extraA = extraCounts[a] || 0;
      const extraB = extraCounts[b] || 0;
      if (extraA !== extraB) return extraA - extraB;
      const whiteA = whiteCounts[a] || 0;
      const whiteB = whiteCounts[b] || 0;
      if (whiteA !== whiteB) return whiteA - whiteB;
      if (rawPreferredA !== rawPreferredB) return rawPreferredA - rawPreferredB;
      return String(a).localeCompare(String(b), 'zh-Hans-CN');
    })[0];
  }

  function distributeByQuota({
    days,
    plans,
    kind,
    getCandidates,
    targets,
    preferredOrder = [],
  }) {
    const remaining = cloneTargets(targets);
    const diagnostics = [];
    const assignments = {};

    const candidateMap = Object.fromEntries(days.map((day) => {
      const ids = (getCandidates(day) || []).filter(Boolean);
      return [day.dateKey, Array.from(new Set(ids))];
    }));

    const availabilityByPerson = {};
    Object.entries(candidateMap).forEach(([dateKey, ids]) => {
      ids.forEach((id) => {
        if (!availabilityByPerson[id]) availabilityByPerson[id] = new Set();
        availabilityByPerson[id].add(dateKey);
      });
    });

    const totalRequested = Object.values(remaining).reduce((sum, value) => sum + Number(value || 0), 0);
    if (totalRequested <= 0) {
      return { assignments, diagnostics };
    }

    const chooseForDay = (day) => {
      const ids = (candidateMap[day.dateKey] || []).filter((id) => (remaining[id] || 0) > 0);
      if (!ids.length) return '';
      return [...ids].sort((a, b) => {
        const availableA = availabilityByPerson[a]?.size || 0;
        const availableB = availabilityByPerson[b]?.size || 0;
        if (availableA !== availableB) return availableA - availableB;
        const remainingA = remaining[a] || 0;
        const remainingB = remaining[b] || 0;
        if (remainingA !== remainingB) return remainingB - remainingA;
        const prefA = preferredOrder.includes(a) ? preferredOrder.indexOf(a) : 999;
        const prefB = preferredOrder.includes(b) ? preferredOrder.indexOf(b) : 999;
        if (prefA !== prefB) return prefA - prefB;
        return String(a).localeCompare(String(b), 'zh-Hans-CN');
      })[0];
    };

    const orderedDays = [...days].sort((a, b) => {
      const countA = (candidateMap[a.dateKey] || []).filter((id) => (remaining[id] || 0) > 0).length;
      const countB = (candidateMap[b.dateKey] || []).filter((id) => (remaining[id] || 0) > 0).length;
      if (countA !== countB) return countA - countB;
      return String(a.dateKey).localeCompare(String(b.dateKey), 'zh-Hans-CN');
    });

    orderedDays.forEach((day) => {
      const chosen = chooseForDay(day);
      if (!chosen) return;
      assignments[day.dateKey] = chosen;
      remaining[chosen] = Math.max(0, Number(remaining[chosen] || 0) - 1);
      (candidateMap[day.dateKey] || []).forEach((id) => availabilityByPerson[id]?.delete(day.dateKey));
    });

    Object.entries(remaining).forEach(([id, left]) => {
      if (left > 0) diagnostics.push(`${kind}:${id} 还差${left}`);
    });
    return { assignments, diagnostics };
  }

  function planFestivalWhiteAssignments(input) {
    const festivalDays = input.festivalDays || [];
    const whiteCounts = cloneCounts(input.whiteCounts);
    const whiteTargets = cloneCounts(input.whiteTargets);
    const molecularCounts = cloneCounts(input.molecularCounts);
    const microCounts = cloneCounts(input.microCounts);
    const molecularTargets = cloneTargets(input.molecularTargets);
    const whiteMicroTargets = cloneTargets(input.whiteMicroTargets);
    const plans = Object.fromEntries(festivalDays.map((day) => [day.dateKey, {
      molecular: '',
      whiteMicro: '',
      white: [],
      diagnostics: [],
    }]));

    const isAvailable = (day, personId, kind, usedSet) => {
      if (!personId) return false;
      if (usedSet.has(personId)) return false;
      return !!input.canAssign?.(day, personId, kind);
    };

    const molecularPreferredGlobal = Array.from(new Set(festivalDays.flatMap((day) => input.getPreferredMolecularOrder?.(day) || [])));
    const whiteMicroPreferredGlobal = Array.from(new Set(festivalDays.flatMap((day) => input.getPreferredWhiteMicroOrder?.(day) || [])));

    const molecularQuotaPlan = distributeByQuota({
      days: festivalDays,
      plans,
      kind: 'molecular',
      getCandidates: (day) => (input.getPreferredMolecularOrder?.(day) || []).filter((id) => isAvailable(day, id, 'molecular', new Set())),
      targets: molecularTargets,
      preferredOrder: molecularPreferredGlobal,
    });
    Object.entries(molecularQuotaPlan.assignments).forEach(([dateKey, personId]) => {
      const plan = plans[dateKey];
      plan.molecular = personId;
      whiteCounts[personId] = (whiteCounts[personId] || 0) + 1;
      molecularCounts[personId] = (molecularCounts[personId] || 0) + 1;
    });

    festivalDays.forEach((day) => {
      const plan = plans[day.dateKey];
      if (!plan.molecular) plan.diagnostics.push('节假日分子未排出');
    });

    const whiteMicroQuotaPlan = distributeByQuota({
      days: festivalDays,
      plans,
      kind: 'whiteMicro',
      getCandidates: (day) => {
        const plan = plans[day.dateKey];
        const used = new Set([plan.molecular].filter(Boolean));
        return (input.getPreferredWhiteMicroOrder?.(day) || []).filter((id) => isAvailable(day, id, 'whiteMicro', used));
      },
      targets: whiteMicroTargets,
      preferredOrder: whiteMicroPreferredGlobal,
    });
    Object.entries(whiteMicroQuotaPlan.assignments).forEach(([dateKey, personId]) => {
      const plan = plans[dateKey];
      plan.whiteMicro = personId;
      whiteCounts[personId] = (whiteCounts[personId] || 0) + 1;
      microCounts[personId] = (microCounts[personId] || 0) + 1;
    });

    festivalDays.forEach((day) => {
      const plan = plans[day.dateKey];
      if (!plan.whiteMicro) plan.diagnostics.push('白班微未排出');
    });

    festivalDays.forEach((day) => {
      const plan = plans[day.dateKey];
      const used = new Set([...plan.white, plan.whiteMicro, plan.molecular].filter(Boolean));
      const whitePreferred = input.getPreferredWhiteOrder?.(day) || [];
      while (plan.white.length < 2) {
        const candidates = whitePreferred.filter((id) => isAvailable(day, id, 'white', used));
        const chosen = chooseByPriority({
          candidates,
          preferredOrder: whitePreferred,
          whiteCounts,
          whiteTargets,
          extraCounts: whiteCounts,
          isOverTargetAllowed: true,
        });
        if (!chosen) {
          plan.diagnostics.push(`白班缺${2 - plan.white.length}人`);
          break;
        }
        plan.white.push(chosen);
        used.add(chosen);
        whiteCounts[chosen] = (whiteCounts[chosen] || 0) + 1;
      }
    });

    festivalDays.forEach((day) => {
      const plan = plans[day.dateKey];
      const diagnostics = [];
      if (molecularQuotaPlan.diagnostics.length) diagnostics.push(...molecularQuotaPlan.diagnostics);
      if (whiteMicroQuotaPlan.diagnostics.length) diagnostics.push(...whiteMicroQuotaPlan.diagnostics);
      plan.quotaDiagnostics = diagnostics;
    });

    return {
      plans,
      counts: {
        white: whiteCounts,
        molecular: molecularCounts,
        micro: microCounts,
      },
    };
  }

  window.SchedulerEngine = {
    planFestivalWhiteAssignments,
  };
})();

