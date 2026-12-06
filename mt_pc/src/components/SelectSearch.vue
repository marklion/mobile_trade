<template>
<el-select :filterable="filterable" ref="select" :filter-method="search_item" v-permission="permission_array" v-model="filter_id" placeholder="请选择" @change="refresh">
    <page-content :search_input="search_input" :search_key="[item_label]" ref="filter" :body_key="body_key" :enable="should_enable" :req_url="get_url" :req_body="req_body" >
        <template v-slot:default="slotProps">
            <el-option v-if="first_item" :label="first_item" :value="0"></el-option>
            <el-option v-for="item in slotProps.content" :key="item.id" :label="$getNestedProperty(item, item_label)" :value="$getNestedProperty(item, item_value)">
            </el-option>
        </template>
    </page-content>
</el-select>
</template>

<script>
import PageContent from './PageContent.vue';
export default {
    name: 'SelectSearch',
    components: {
        "page-content": PageContent,
    },
    props: {
        permission_array: Array,
        body_key: String,
        get_url: String,
        first_item: String,
        filterable: Boolean,
        item_label: String,
        item_value: String,
        value: [String, Number],
        req_body: {
            type: Object,
            default: function () {
                return {};
            }
        }
    },
    computed: {
        should_enable: function () {
            if (!this.permission_array || this.permission_array.length === 0) {
                return true;
            }
            let ret = false;
            for (let index = 0; index < this.permission_array.length; index++) {
                const element = this.permission_array[index];
                if (this.$hasPermission(element)) {
                    ret = true;
                    break;
                }
            }
            return ret;
        }
    },
    data: function () {
        const hasValue = this.value !== undefined && this.value !== null && this.value !== '';
        let initialFilterId;
        if (hasValue) {
            initialFilterId = this.value;
        } else if (this.first_item) {
            initialFilterId = 0;
        } else {
            initialFilterId = '';
        }
        return {
            search_input: '',
            filter_id: initialFilterId,
            is_waiting: false,

        };
    },
    watch: {
        filter_id: function () {
            this.$emit('input', this.filter_id);
        },
        value: function (newValue) {
            if (newValue !== this.filter_id) {
                this.filter_id = (newValue === undefined || newValue === null) ? '' : newValue;
            }
        }
    },
    methods: {
        refresh: function () {
            this.$nextTick(() => {
                this.$emit('refresh', this.value);
                this.$emit('on-change', {
                    name: this.$refs.select.selectedLabel,
                    id: this.filter_id
                });
                this.$refs.filter.cancel_search(this.$refs.filter.cur_page);
            });
        },
        reload: function (input) {
            this.search_input = input;
            if (input) {
                this.$refs.filter.req_body.search_key = input;
                this.$refs.filter.do_search();
            } else {
                delete this.$refs.filter.req_body.search_key;
                this.$refs.filter.cancel_search();
            }
        },
        search_item: function (input) {
            this.search_input = input;
            if (!this.is_waiting) {
                this.is_waiting = true;
                setTimeout(() => {
                    if (this.search_input.length == 0) {
                        delete this.$refs.filter.req_body.search_key;
                        this.$refs.filter.cancel_search();
                    } else {
                        this.$refs.filter.req_body.search_key = this.search_input;
                        this.$refs.filter.do_search();
                    }
                    this.is_waiting = false;
                }, 500);
            }
        },

    }
}
</script>

<style>

</style>
