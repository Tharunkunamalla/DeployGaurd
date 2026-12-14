import js from '@eslint/js'
import globals from 'globals'
import react from 'eslint-plugin-react'
import hooks from 'eslint-plugin-react-hooks'

export default [
 {ignores:['**/node_modules/**','**/dist/**','**/coverage/**']},
 {files:['**/*.{js,jsx}'],rules:js.configs.recommended.rules},
 {files:['server/**/*.js','demo-service/**/*.js'],languageOptions:{sourceType:'commonjs',globals:globals.node}},
 {files:['server/tests/**/*.js'],languageOptions:{globals:globals.jest}},
 {files:['client/**/*.{js,jsx}'],languageOptions:{globals:globals.browser,parserOptions:{ecmaFeatures:{jsx:true}}},plugins:{react,'react-hooks':hooks},rules:{
 'react/jsx-uses-react':'error','react/jsx-uses-vars':'error','react/jsx-key':'error','react-hooks/rules-of-hooks':'error','react-hooks/exhaustive-deps':'error'
 }}
]
