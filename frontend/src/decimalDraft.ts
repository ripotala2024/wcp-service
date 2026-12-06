/** Exact lexical draft validation. No coercion, rounding or zero substitution.
 * Empty quantity/price means missing input, not a valid calculated value.
 * This is UI feedback only; the server remains the validation authority.
 */
const decimal=/^(0|[1-9][0-9]{0,15})(\.[0-9]{1,8})?$/;
const fraction=/^(?:0(?:\.\d{1,8})?|1(?:\.0{1,8})?)$/;
export const isDecimalDraft=(value:string)=>decimal.test(value);
export const isOptionalDecimalDraft=(value:string)=>value===''||isDecimalDraft(value);
export const isFractionDraft=(value:string)=>fraction.test(value);
export const DECIMAL_DRAFT_HINT='请输入非负十进制数（整数最多16位，小数最多8位）。空值表示未填写，不表示零。';
export const FRACTION_DRAFT_HINT='请输入0至1的非负十进制比例，最多8位小数。计取状态下必须明确填写，包括零。';
