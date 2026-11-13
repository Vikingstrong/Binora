import {test} from 'node:test';
import assert from 'node:assert/strict';
import {editorShortcut} from '../src/components/dashboard/editor-shortcuts.ts';
const event=(key,extra={})=>({key,ctrlKey:true,metaKey:false,shiftKey:false,altKey:false,...extra});
test('editor shortcuts support Ctrl/Cmd, redo and Russian keyboard layout',()=>{
 assert.equal(editorShortcut(event('z'),false),'undo');
 assert.equal(editorShortcut(event('z',{ctrlKey:false,metaKey:true}),false),'undo');
 for(const key of ['z','Z','я','Я'])assert.equal(editorShortcut(event(key,{shiftKey:true}),false),'redo');
 for(const key of ['y','Y','н','Н'])assert.equal(editorShortcut(event(key),false),'redo');
});
test('form editing, clipboard shortcuts and unrelated combinations remain native',()=>{
 assert.equal(editorShortcut(event('z'),true),null);
 assert.equal(editorShortcut(event('v'),false),null);
 assert.equal(editorShortcut(event('z',{ctrlKey:false}),false),null);
 assert.equal(editorShortcut(event('z',{altKey:true}),false),null);
});
