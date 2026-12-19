import { useState, useEffect, useRef } from 'react';

/**
 * Smoothly animates numeric transitions over time (count-up / count-down).
 * Handles raw numbers, numbers with prefixes/suffixes, and currency formatting.
 */
export default function AnimatedNumber({ 
  value, 
  duration = 400, 
  className = '', 
  decimals = null, 
  formatter = null 
}) {
  // Always parse safely first
  const stringVal = value !== null && value !== undefined ? String(value) : '';
  const match = stringVal.match(/^([^0-9.-]*)([0-9,.]+)([^0-9]*)$/);
  const isParsable = !!match;

  const prefix = match ? match[1] : '';
  const numStr = match ? match[2].replace(/,/g, '') : '0';
  const suffix = match ? match[3] : '';
  const parsed = parseFloat(numStr);
  const targetNum = isNaN(parsed) ? 0 : parsed;

  const detectedDecimals = decimals !== null 
    ? decimals 
    : (numStr.includes('.') ? (numStr.split('.')[1] || '').length : 0);

  // Hooks must ALWAYS be called unconditionally at top-level
  const [currentNum, setCurrentNum] = useState(targetNum);
  const animFrameRef = useRef(null);

  useEffect(() => {
    if (!isParsable) return;

    const startNum = currentNum;
    const endNum = targetNum;

    if (startNum === endNum) return;

    const startTime = performance.now();

    const animate = (currentTime) => {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);

      // Ease out cubic
      const ease = 1 - Math.pow(1 - progress, 3);
      const nextVal = startNum + (endNum - startNum) * ease;

      setCurrentNum(nextVal);

      if (progress < 1) {
        animFrameRef.current = requestAnimationFrame(animate);
      } else {
        setCurrentNum(endNum);
      }
    };

    animFrameRef.current = requestAnimationFrame(animate);

    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [targetNum, duration, isParsable]);

  if (value === null || value === undefined) return null;

  if (!isParsable) {
    return <span className={className}>{value}</span>;
  }

  const formatNumber = (num) => {
    if (formatter) return formatter(num);

    const fixed = num.toFixed(detectedDecimals);
    if ((match && match[2].includes(',')) || num >= 1000) {
      const parts = fixed.split('.');
      parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      return parts.join('.');
    }
    return fixed;
  };

  return (
    <span className={`inline-block tabular-nums transition-colors ${className}`}>
      {prefix}{formatNumber(currentNum)}{suffix}
    </span>
  );
}
